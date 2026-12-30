import type { BinderPage, PackSet, PulledCard } from '../shared/types.ts';
import { t } from './i18n/index.ts';
import { fromServer } from './i18n/server.ts';
import type { AdminPeople, BinderFor, CardDetail, Collection, FriendState, Household, JoinOffer, ListName, Person, PersonBinder, Profile, PricePoint, ScanResult, Session, Trend, SearchHit, Series, SharedPiles, Status, WishCard } from '../shared/types.ts';

/** A nickname for a Pokémon; `added` ones were added by the site's owners, the rest come with the site. */
export interface Nickname {
  nick: string;
  name: string;
  added: boolean;
}

/** Called when the server says this device isn't signed in. */
export const onLocked = { fn: () => {} };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init?.body ? { ...init, headers: { 'content-type': 'application/json' } } : init);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401 && path !== '/login') onLocked.fn();
  if (!res.ok) throw new Error(body.error ? fromServer(body.error) : t.common.wentWrong(res.status));
  return body;
}

const fancyPart = (fancy: boolean) => (fancy ? 'fancy=1' : 'fancy=0');

export const api = {
  cards: () => call<WishCard[]>('/cards'),
  /** A card's page, whether or not it's on a list. */
  look: (id: string) => call<CardDetail>(`/look/${encodeURIComponent(id)}`),
  lookHistory: (c: CardDetail) => call<{ history: PricePoint[]; trend: Trend }>(`/look/${encodeURIComponent(c.id)}/history?product=${c.productId ?? ''}&variant=${encodeURIComponent(c.variant)}&now=${c.trend.now ?? ''}`),
  /** `within` keeps the search inside one expansion, one artist's cards, or both. */
  search: (q: string, fancy: boolean, signal?: AbortSignal, within: { set?: string; artist?: string } = {}) =>
    call<SearchHit[]>(`/search?q=${encodeURIComponent(q)}&${fancyPart(fancy)}${within.set ? `&set=${encodeURIComponent(within.set)}` : ''}${within.artist ? `&artist=${encodeURIComponent(within.artist)}` : ''}`, { signal }),
  /** Artists whose name matches what is being typed. */
  artists: (q: string, signal?: AbortSignal) => call<string[]>(`/artists?q=${encodeURIComponent(q)}`, { signal }),
  /** Cards the live scanner named, as found cards with pictures. */
  worth: (ids: string[]) => call<Record<string, number | null>>(`/worth?ids=${ids.map(encodeURIComponent).join(',')}`),
  /** Each card's product number on TCGplayer; null where it isn't listed. */
  listings: (ids: string[]) => call<Record<string, number | null>>(`/listings?ids=${ids.map(encodeURIComponent).join(',')}`),
  piles: () => call<SharedPiles>('/piles'),
  sharePile: (to: { member?: number; friend?: string }, ids: string[]) => call<{ ok: true }>('/piles', { method: 'POST', body: JSON.stringify({ member: to.member, friend: to.friend, ids }) }),
  dropPile: (id: number) => call<{ ok: true }>(`/piles/${id}`, { method: 'DELETE' }),
  hits: (ids: string[]) => call<SearchHit[]>(`/hits?ids=${ids.map(encodeURIComponent).join(',')}`),
  scannerReady: () => call<{ ready: boolean }>('/scanner'),
  sets: () => call<Series[]>('/sets'),
  setCards: (id: string, fancy: boolean, signal?: AbortSignal) => call<SearchHit[]>(`/sets/${encodeURIComponent(id)}/cards?${fancyPart(fancy)}`, { signal }),
  add: (id: string, list: ListName) => call<WishCard>('/cards', { method: 'POST', body: JSON.stringify({ id, list }) }),
  update: (id: string, patch: Partial<Pick<WishCard, 'note' | 'target' | 'want' | 'list' | 'qty' | 'gotBy' | 'variant'>>) => call<CardDetail>(`/cards/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  remove: (id: string) => call<{ ok: true }>(`/cards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  status: () => call<Status>('/status'),
  /** Sends a photo to be read: the Mac's quick reader, the slower one that copes with glare and odd angles, or both for a binder page. */
  scan: async (photo: Blob, how: 'quick' | 'deep' | 'page'): Promise<ScanResult> => {
    const res = await fetch(`/api/scan${how === 'quick' ? '' : `?${how}=1`}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: photo });
    const body = (await res.json().catch(() => ({}))) as ScanResult & { error?: string };
    if (res.status === 401) onLocked.fn();
    if (!res.ok) throw new Error(body.error ? fromServer(body.error) : t.common.wentWrong(res.status));
    return body;
  },
  pages: () => call<BinderPage[]>('/pages'),
  savePages: (pages: BinderPage[]) => call<BinderPage[]>('/pages', { method: 'PUT', body: JSON.stringify({ pages }) }),
  packPrice: (setId: string) => call<{ pack: number; box: number | null; basis: 'market' | 'list' }>(`/packs/price/${encodeURIComponent(setId)}`),
  packSets: () => call<PackSet[]>('/packs/sets'),
  openPacks: (setId: string, count: number) => call<{ packs: PulledCard[][] }>('/packs/open', { method: 'POST', body: JSON.stringify({ setId, count }) }),
  nicknames: () => call<Nickname[]>('/nicknames'),
  addNickname: (nick: string, pokemon: string) => call<Nickname[]>('/nicknames', { method: 'POST', body: JSON.stringify({ nick, pokemon }) }),
  removeNickname: (nick: string) => call<Nickname[]>(`/nicknames?nick=${encodeURIComponent(nick)}`, { method: 'DELETE' }),
  session: () => call<Session>('/session'),
  /** This collection's name and what it shows other members. */
  saveCollection: (patch: { name?: string; profile?: boolean; binderFor?: BinderFor; showValue?: boolean; favourite?: string | null }) => call<Collection>('/collection', { method: 'PATCH', body: JSON.stringify(patch) }),
  /** Everyone who shows a profile, one profile, and its whole binder when you may open it. */
  people: () => call<Person[]>('/people'),
  profile: (slug: string) => call<Profile>(`/people/${encodeURIComponent(slug)}`),
  personBinder: (slug: string) => call<PersonBinder>(`/people/${encodeURIComponent(slug)}/binder`),
  /** Ask to be friends (or say yes to their asking); and take that back, say no, or stop being friends. */
  befriend: (slug: string) => call<{ friend: FriendState }>(`/friends/${encodeURIComponent(slug)}`, { method: 'POST' }),
  unfriend: (slug: string) => call<{ friend: FriendState }>(`/friends/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
  /** Who shares these lists, the link that lets one more person in, and using such a link. */
  household: () => call<Household>('/household'),
  makeLink: () => call<Household & { token: string }>('/household/link', { method: 'POST' }),
  dropLink: () => call<Household>('/household/link', { method: 'DELETE' }),
  peekLink: (token: string) => call<JoinOffer>('/household/peek', { method: 'POST', body: JSON.stringify({ token }) }),
  useLink: (token: string, bring: boolean) => call<{ ok: true }>('/household/join', { method: 'POST', body: JSON.stringify({ token, bring }) }),
  leave: () => call<{ ok: true }>('/household/leave', { method: 'POST', body: JSON.stringify({ confirm: true }) }),
  /** For admins: who can sign in and who is invited. Each change answers with the new lists. */
  adminPeople: () => call<AdminPeople>('/admin/people'),
  invite: (login: string, join: boolean) => call<AdminPeople>('/admin/invites', { method: 'POST', body: JSON.stringify({ login, join }) }),
  uninvite: (login: string) => call<AdminPeople>(`/admin/invites/${encodeURIComponent(login)}`, { method: 'DELETE' }),
  removeUser: (id: number, lists = false) => call<AdminPeople>(`/admin/users/${id}${lists ? '?lists=delete' : ''}`, { method: 'DELETE' }),
  setApproval: (approval: boolean) => call<AdminPeople>('/admin/signup', { method: 'POST', body: JSON.stringify({ approval }) }),
  /** A request to join: approve, decline or block it; lifting a block forgets the person. */
  decide: (id: number, action: 'approve' | 'decline' | 'block') => call<AdminPeople>(`/admin/requests/${id}`, { method: 'POST', body: JSON.stringify({ action }) }),
  unblock: (id: number) => call<AdminPeople>(`/admin/requests/${id}`, { method: 'DELETE' }),
  /** Someone signed in but not invited asks to be let in, with a short note if they like. */
  join: (note: string) => call<{ status: 'new' | 'pending' | 'approved' | 'declined' }>('/join', { method: 'POST', body: JSON.stringify({ note }) }),
  login: (password: string) => call<{ ok: true }>('/login', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => call<{ ok: true }>('/logout', { method: 'POST' }),
  /** The welcome tour has been seen: the account remembers it for every device. */
  sawTour: () => call<{ ok: true }>('/tour', { method: 'POST' }),
  /** Deletes your own account (and your lists, when nobody shares them). The username is typed out to confirm. */
  deleteAccount: (confirm: string) => call<{ ok: true; listsDeleted: boolean }>('/account', { method: 'DELETE', body: JSON.stringify({ confirm }) }),
};
