const key = "lumi-pending-invitation";
const valid = /^[a-f0-9]{16}$/;

export function rememberInvitation(code: string): void {
  if (!valid.test(code)) return;
  try { sessionStorage.setItem(key, code); } catch { /* The original link still works. */ }
}

export function pendingInvitation(): string | null {
  const linked = /^#profile\/invite\/([a-f0-9]{16})$/.exec(location.hash)?.[1];
  if (linked) return linked;
  try {
    const code = sessionStorage.getItem(key);
    return code && valid.test(code) ? code : null;
  } catch { return null; }
}

export function forgetInvitation(code?: string): void {
  try {
    if (!code || sessionStorage.getItem(key) === code) sessionStorage.removeItem(key);
  } catch { /* Invitations never grant access by themselves. */ }
  const linked = /^#profile\/invite\/([a-f0-9]{16})$/.exec(location.hash)?.[1];
  if (linked && (!code || code === linked)) history.replaceState(null, "", location.pathname + location.search + "#profile");
}
