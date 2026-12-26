// Where an account and its movements are.

export const accountAt = (id: string): string => `/hesaplar/${encodeURIComponent(id)}`;

/** The movements of one account or of several, with one of them open. */
export function movesOf(ids: string | readonly string[], open = ""): string {
  const query = new URLSearchParams([ids].flat().map((id) => ["account", id]));
  if (open) {
    query.set("satir", open);
  }
  return `/islemler?${query.toString()}`;
}
