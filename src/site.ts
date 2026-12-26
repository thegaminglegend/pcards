/**
 * The few facts about this copy of the site that the About text and its links are made from.
 * Someone running their own copy changes this file and nothing else.
 */

/** Where the code lives. */
export const REPO_URL = 'https://github.com/thegaminglegend/pcards';

/**
 * Whether the repository can be seen by everyone. While this is false no link to GitHub is shown
 * anywhere (a link to a private repository is a "not found" page for everybody else). Turn it on
 * once the repository is public.
 */
export const REPO_PUBLIC = true;

/**
 * The voluntary "help with hosting" page. About links here with one quiet line (the owner's choice,
 * 25 Dec 2026): nothing is unlocked by giving, and it is never a pop-up or on the landing page.
 */
export const DONATE_URL = 'https://buymeacoffee.com/mosesZhao';

/** The youngest the site is meant for. */
export const MIN_AGE = 13;

/** The link to the code, or nothing while the repository is private. */
export const repoLink = REPO_PUBLIC ? REPO_URL : null;
