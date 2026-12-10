import type { Message } from './types';

/**
 * The source catalog: every key lives here first (the other languages are
 * typed against it). Keys are grouped by area: `area.thing`. Add a screen's
 * strings here, then its translation in ru.ts.
 */
export const en = {
  // Shared kit
  'ui.close': 'Close',
  'ui.dismiss': 'Dismiss',

  // Shell
  'shell.home': 'Cook, home',
  'shell.search': 'Search recipes',
  'shell.shoppingList': 'Shopping list',
  'shell.account': 'Account',
  'shell.signedInAs': 'Signed in as',
  'shell.theme': 'Theme',
  'shell.theme.system': 'System',
  'shell.theme.light': 'Light',
  'shell.theme.dark': 'Dark',
  'shell.language': 'Language',
  'shell.signOut': 'Sign out',
  'shell.yourAccount': 'Your account',

  // Roles
  'role.owner': 'Owner',
  'role.editor': 'Can edit',
  'role.viewer': 'Can view',

  // Home and cookbook list
  'home.greeting': 'Hi, {name}',
  'home.wantToCook': 'Want to cook',
  'home.seeAll': 'See all',
  'home.prompt': 'What are we cooking?',
  'home.yourCookbooks': 'Your cookbooks',
  'home.sharedWithYou': 'Shared with you',
  'home.empty.title': 'Start a cookbook',
  'home.empty.body':
    'A cookbook holds your recipes. Make one for the family, one for baking, one for experiments.',
  'cookbook.recipes': { one: '{count} recipe', other: '{count} recipes' },
  'cookbook.from': 'From {name}',
  'cookbook.new': 'New cookbook',
  'cookbook.name': 'Name',
  'cookbook.nameHelp': 'For example “Family favourites” or “Baking”.',
  'cookbook.cancel': 'Cancel',
  'cookbook.create': 'Create cookbook',
  'cookbook.creating': 'Creating…',

  // Sign in
  'signIn.title': 'Sign in',
  'signIn.lead': 'No password needed: we’ll email you a link.',
  'signIn.accountDeleted': 'Your account and the cookbooks you owned have been deleted.',
  'signIn.expired': 'That link has expired or was already used. Enter your email for a new one.',
  'signIn.email': 'Email',
  'signIn.submit': 'Email me a sign-in link',
  'signIn.sending': 'Sending link…',
  'signIn.checkTitle': 'Check your email',
  'signIn.sentBefore': 'We sent a sign-in link to ',
  'signIn.sentAfter': '. It works once, for the next 24 hours.',
  'signIn.nothingThere': 'Nothing there? Check spam, or ',
  'signIn.anotherAddress': 'use another address',
  'signIn.botBlocked':
    'The “not a bot” check couldn’t load. Allow challenges.cloudflare.com in your content blocker, or try another browser.',
  'signIn.botPending': 'Finish the “not a bot” check above, then try again.',

  // Welcome
  'welcome.title': 'Welcome to Cook',
  'welcome.lead': 'One thing before you start.',
  'welcome.name': 'Your name',
  'welcome.nameHelp': 'Family members see this instead of your email.',
  'welcome.namePlaceholder': 'e.g. Grandma Olga',
  'welcome.continue': 'Continue',
  'welcome.saving': 'Saving…',

  // Page descriptions
  'meta.description': 'A private cookbook for your family.',
} satisfies Record<string, Message>;

export type MessageKey = keyof typeof en;
