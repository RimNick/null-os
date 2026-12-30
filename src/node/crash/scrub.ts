const clean = (s: string) => s.replace(/([\\/]+(?:Users|home)[\\/]+)[^\\/\s:"')]+/gi, '$1player').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(email)').replace(/([?#&][\w-]*=)[^&\s"')]+/g, '$1(hidden)').slice(0, 2000);

/** Removes everything that could point at a person. Kept apart from Sentry so it can be tested. */
export function scrub<T extends object>(event: T): T {
  const e = event as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  delete e.user; delete e.server_name; delete e.breadcrumbs; delete e.request; delete e.extra; delete e.modules;
  const c = e.contexts ?? {};
  e.contexts = Object.fromEntries(['os', 'runtime', 'crash'].filter((k) => c[k]).map((k) => [k, c[k]]));
  if (typeof e.message === 'string') e.message = clean(e.message);
  for (const x of e.exception?.values ?? []) {
    if (typeof x.value === 'string') x.value = clean(x.value);
    for (const f of x.stacktrace?.frames ?? []) { delete f.vars; for (const k of ['filename', 'abs_path', 'module']) if (typeof f[k] === 'string') f[k] = clean(f[k]); }
  }
  return event;
}
