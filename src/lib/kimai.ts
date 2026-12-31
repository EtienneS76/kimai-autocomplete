import { fetch } from "@tauri-apps/plugin-http";
import { normalizeKimaiUrl } from "./url";

export interface KimaiUser {
  id: number;
  username: string;
  alias?: string | null;
}

export interface KimaiConnection {
  user: KimaiUser;
  version: string;
}

export interface KimaiCustomer {
  id: number;
  name: string;
  visible?: boolean;
}

export interface KimaiProject {
  id: number;
  name: string;
  customer: number;
  parentTitle?: string;
  visible?: boolean;
  globalActivities?: boolean;
}

export interface KimaiActivity {
  id: number;
  name: string;
  /** null = activité globale, utilisable sur tous les projets. */
  project: number | null;
  parentTitle?: string;
  visible?: boolean;
}

export interface KimaiTimesheet {
  id: number;
  begin: string;
  end: string | null;
  duration: number;
  project: number;
  activity: number;
  description?: string | null;
  tags: string[];
}

export interface NewTimesheet {
  /** Date-heure locale au format YYYY-MM-DDTHH:mm:ss (HTML5 local). */
  begin: string;
  end: string;
  project: number;
  activity: number;
  description?: string;
  /** Tags séparés par des virgules. */
  tags?: string;
}

export class KimaiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * Ne garde que l'origine d'une URL saisie (ex. une URL de page collée depuis le navigateur),
 * en ajoutant https:// si absent et en passant http en https (hors local) : voir ./url.
 */
export function normalizeBaseUrl(input: string): string {
  const raw = input.trim();
  if (!raw) return "";
  try {
    return normalizeKimaiUrl(raw);
  } catch {
    return raw.replace(/\/+$/, "");
  }
}

type Query = Record<string, string | number | undefined>;

/** Client de l'API REST Kimai (authentification par token API Bearer). */
export class KimaiClient {
  readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly token: string,
  ) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
  }

  private url(path: string, query?: Query): string {
    const qs = Object.entries(query ?? {})
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join("&");
    return `${this.baseUrl}/api${path}${qs ? `?${qs}` : ""}`;
  }

  private async request<T>(method: string, path: string, query?: Query, body?: unknown): Promise<T> {
    const url = this.url(path, query);
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.token.trim()}`,
          Accept: "application/json",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      // Le plugin http rejette souvent avec une chaîne (ex. URL non autorisée par les capabilities).
      throw new KimaiError(`Impossible de joindre ${url} : ${errorText(e)}`);
    }
    if (!res.ok) {
      const text = (await res.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 300);
      const hint = res.status === 401 || res.status === 403 ? " (token API refusé ?)" : "";
      throw new KimaiError(
        `Kimai a répondu HTTP ${res.status}${hint} sur ${method} ${url}${text ? ` : ${text}` : ""}`,
        res.status,
      );
    }
    return (await res.json()) as T;
  }

  /** Vérifie l'URL et le token, et renvoie l'utilisateur connecté. */
  async testConnection(): Promise<KimaiConnection> {
    const [user, version] = await Promise.all([
      this.request<KimaiUser>("GET", "/users/me"),
      this.request<{ version: string }>("GET", "/version").catch(() => ({ version: "?" })),
    ]);
    return { user, version: version.version };
  }

  customers(): Promise<KimaiCustomer[]> {
    return this.request("GET", "/customers", { visible: 1 });
  }

  projects(): Promise<KimaiProject[]> {
    return this.request("GET", "/projects", { visible: 1, ignoreDates: 1 });
  }

  activities(): Promise<KimaiActivity[]> {
    return this.request("GET", "/activities", { visible: 1 });
  }

  /** Entrées de l'utilisateur courant commençant entre `begin` et `end` (dates-heures locales). */
  async timesheets(begin: string, end: string): Promise<KimaiTimesheet[]> {
    const all: KimaiTimesheet[] = [];
    for (let page = 1; page < 20; page++) {
      const batch = await this.request<KimaiTimesheet[]>("GET", "/timesheets", {
        begin,
        end,
        size: 500,
        page,
        orderBy: "begin",
        order: "ASC",
      }).catch((e) => {
        // Kimai renvoie 404 quand la page demandée n'existe pas.
        if (e instanceof KimaiError && e.status === 404 && page > 1) return [];
        throw e;
      });
      all.push(...batch);
      if (batch.length < 500) break;
    }
    return all;
  }

  createTimesheet(t: NewTimesheet): Promise<KimaiTimesheet> {
    return this.request("POST", "/timesheets", undefined, t);
  }

  /** Supprime une entrée Kimai (utilisé pour regrouper des lignes fragmentées). */
  deleteTimesheet(id: number): Promise<unknown> {
    return this.request("DELETE", `/timesheets/${id}`);
  }

  /** Met à jour la description d'une entrée déjà présente dans Kimai. */
  updateTimesheetDescription(id: number, description: string): Promise<KimaiTimesheet> {
    return this.request("PATCH", `/timesheets/${id}`, undefined, { description });
  }
}

function errorText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}
