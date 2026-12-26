<div align="center">

<img src="public/icons/icon-192.png" width="96" height="96" alt="P Cards icon: two cards, the front one with a gold foil band">

# P Cards

**A free wish list and binder for Pokémon cards, made for a phone at a card show.**

[![Checks](https://github.com/thegaminglegend/pcards/actions/workflows/ci.yml/badge.svg)](https://github.com/thegaminglegend/pcards/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-2f6f4f.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-React%20%2B%20Fastify-3178c6.svg)
![Interface: English and Chinese](https://img.shields.io/badge/interface-English%20%C2%B7%20%E4%B8%AD%E6%96%87-8a6d1f.svg)

**[Try it at cards.moseszhao.com](https://cards.moseszhao.com)** · **[Watch the film](https://www.youtube.com/watch?v=FT2qXX4YuXA)** · **[Run your own](#run-your-own)**

<a href="https://buymeacoffee.com/mosesZhao"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" height="44" alt="Buy me a coffee"></a>

<sub>Entirely optional: it helps keep the site live and updated.</sub>

</div>

Keep the cards you want and the cards you own, see what each is worth on TCGplayer today and where that price has been. Cards are shown as cards you can pick up and turn.

> **An unofficial fan project.** Not affiliated with, endorsed, sponsored or approved by Nintendo, The Pokémon Company, Creatures, Game Freak or TCGplayer. Pokémon and card names, pictures and logos belong to their owners. This repository holds code: no card scans, set logos or anything made from them. The one exception is the card back shown on face-down cards.

## Why we made it

My wife and I started collecting Pokémon cards and couldn't find anything free and good for keeping track of them: what we want, what we own, and what a fair price is when we're standing at a table at a convention. So we made our own. It leans toward the problems we kept running into: checking a price quickly on a phone, adding up a few cards before bargaining, scanning a card instead of typing its name, and laying a binder out the way it sits on the shelf. It's free, and we'd like other people to be able to try it too.

## What it does

- **Wish list and binder**, with notes, target prices, and a binder laid out in pages of pockets.
- **Prices and their history**: today's TCGplayer market price, the last year as a chart, and a plain sentence about where the price stands.
- **Search** by name in English or Chinese, by nickname, or by walking through the expansions.
- **Live scan**: point the phone's camera at a card and it is named on the device, with no photo sent anywhere, and its centring can be checked. The scanner is a separate library of ours, included here ready-built in `vendor/`.
- **Pack opening, for fun**: tear a pretend pack with collectors' pull rates, and see what the same packs would have cost. No real money is involved and nothing can be won or cashed in. It is not gambling; if anything it shows why not to.
- **Accounts**: people sign in with GitHub or Google. The person running the site chooses whether newcomers wait for approval or get in straight away. Each gets lists of their own and can choose to show a profile and their binder to the others.
- **English and Chinese** interface.

React 19 and Vite in front, Fastify 5 and Node's built-in SQLite behind, TypeScript throughout.

## The hosted copy

The maintainer runs one copy at **[cards.moseszhao.com](https://cards.moseszhao.com)**. It is free and stays free. Sign in there with GitHub or Google; if new people are being approved first, you are put on the list to be let in. It runs on a small computer at home, so nobody is owed a place, and you can always run your own.

## Run your own

You need Docker, or Node 22.13 or newer.

### With Docker

```bash
git clone https://github.com/thegaminglegend/pcards.git
cd pcards
docker build -t card-wishlist .
mkdir -p data
```

Give it a way to sign in before it first starts (it refuses to start open to the internet without one). Either a shared password:

```bash
docker run --rm -it -v "$PWD/data:/data" card-wishlist npm run set-password
```

or GitHub sign-in (see below), or both. Then:

```bash
docker run -d --name cards --restart unless-stopped -p 15190:15190 -v "$PWD/data:/data" card-wishlist
```

The site is at `http://localhost:15190`. Put it behind HTTPS (a reverse proxy or a tunnel) before using it from anywhere else. `deploy/compose.pi.yml` and `deploy/pi-deploy.sh` are how the maintainer's own copy runs on a Raspberry Pi behind a Cloudflare Tunnel; read them as an example, not as something to run unchanged.

### Without Docker

```bash
npm ci
npm run dev        # the app on http://localhost:15177, the API beside it
npm run build && npm start   # one server for both
npm test
```

### GitHub sign-in

1. On GitHub: Settings, Developer settings, OAuth Apps, **New OAuth App**. Homepage URL is your site's address; the callback URL is that address followed by `/api/auth/github/callback`.
2. Run `npm run set-github` (in Docker: `docker run --rm -it -v "$PWD/data:/data" card-wishlist npm run set-github`). It asks for the app's client ID and secret and for your own GitHub username, who becomes the admin.
3. Restart the site. You sign in first; then the admin screen (at the top of **People**, or from your picture) is where you approve people, invite them, or let anyone in.

Google sign-in is set up the same way with `npm run set-google` (a Google Cloud OAuth web client; the callback is your address followed by `/api/auth/google/callback`).

The sign-in asks GitHub for no permissions. It learns the public username, picture and account number, and nothing else.

### Where your data lives

Everything is in the `data/` folder (`/data` in the container), which is never in git:

| File | What it is |
| --- | --- |
| `wishlist.db` | Every list, note and binder page (SQLite) |
| `backups/` | A copy of the database for each of the last 30 days, with a readable JSON beside it |
| `auth.json` | The shared password, as a hash |
| `site.env` | The GitHub sign-in's ID and secret and the admin's username. Keep it secret |
| `archive/` | Daily price files, fetched as needed |
| `card-index/` | The live scanner's index of every card. It is made from card pictures, so it is not included, and the tool that makes it is not public yet: without it the Scan button stays hidden and everything else works |

Back up `data/` somewhere else. To move the site, copy the folder.

### What a copy of yours needs from you

- **Your own name on it.** `src/site.ts` holds the repository address, the donation link and the few facts the About text is made from. The sign-in page (`src/Door.tsx`, `src/i18n/*/welcome.tsx`) and `index.html` name the maintainer and his address: change them to yours.
- **The same care.** If other people use your copy, the notes below apply to you as the one running it.

## Where prices and card details come from

- [TCGdex](https://tcgdex.dev) for card details, pictures, sets and today's price.
- [tcgcsv](https://tcgcsv.com), a daily mirror of TCGplayer's public prices, for price history.
- The [Pokémon TCG API](https://pokemontcg.io) for a few set logos TCGdex lacks.

Prices are estimates and are often a day old. Nothing here is an offer to buy or sell, or advice. Pull rates are counts made by collectors, each named beside its figures; Pokémon publishes no official odds for English packs. All of these are other people's free services: be gentle with them, and expect things to break when they change.

## Suggest a nickname

Search understands the names collectors really use ("创世神" for Arceus). To add one for everybody, [open a nickname suggestion](../../issues/new?template=nickname.yml).

## Privacy, terms and security

- [PRIVACY.md](PRIVACY.md): what the hosted copy keeps about you, in plain words.
- [TERMS.md](TERMS.md): the few rules of the hosted copy.
- [SECURITY.md](SECURITY.md): how to report a problem privately.

The site is not meant for children under 13.

## Keeping it live

P Cards is free. If you'd like to help keep the site live and keep it updated, you can buy me a coffee (the **Sponsor** button at the top of this page leads to the same place). It is entirely voluntary: giving gets you nothing extra, not giving costs you nothing, and no part of the site will ever be paid for.

<a href="https://buymeacoffee.com/mosesZhao"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" height="44" alt="Buy me a coffee"></a>

## Licence

The code is under the [MIT licence](LICENSE). That covers the code only. It gives no rights to Pokémon names, card pictures, logos or price data, which belong to their owners. The card back picture is Pokémon's, kept here only so face-down cards look right in a free fan project.
