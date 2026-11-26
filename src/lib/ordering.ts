/**
 * Range d'abord les éléments « À définir » (sans projet / activité), puis les autres.
 * L'ordre d'origine est conservé à l'intérieur de chaque groupe (tri stable).
 */
export function toDefineFirst<T>(items: readonly T[], isToDefine: (item: T) => boolean): { toDefine: T[]; rest: T[] } {
  const toDefine: T[] = [];
  const rest: T[] = [];
  for (const it of items) (isToDefine(it) ? toDefine : rest).push(it);
  return { toDefine, rest };
}

/** Sans projet ou sans activité Kimai. */
export const lacksAssignment = (a?: { kimaiProjectId?: number; kimaiActivityId?: number } | null) =>
  a?.kimaiProjectId === undefined || a?.kimaiActivityId === undefined;
