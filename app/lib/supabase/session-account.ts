// The identity in a cached protected screen must match the session that
// supplies the token for that screen's request. The server still validates
// every bearer token and enforces all authorization independently.
export function sessionTokenForAccount(
  session: { user?: { id?: string }; access_token?: string } | null | undefined,
  accountId: string,
): string | null {
  return accountId &&
    session?.user?.id === accountId &&
    typeof session.access_token === "string" &&
    session.access_token.length > 0
    ? session.access_token
    : null;
}
