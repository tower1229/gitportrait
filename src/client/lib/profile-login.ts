/** Accept a login, @handle or a profile URL. Preserve the original case for the route. */
export function parseProfileLogin(value: string): string {
  const raw = value.trim();
  const login =
    raw.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)\/?(?:[?#].*)?$/i)?.[1] ??
    raw.replace(/^@/, "");
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login) ? login : "";
}
