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
  'shell.mealPlan': 'Meal plan',
  'shell.account': 'Account',
  'shell.signedInAs': 'Signed in as',
  'shell.theme': 'Theme',
  'shell.theme.system': 'System',
  'shell.theme.light': 'Light',
  'shell.theme.dark': 'Dark',
  'shell.language': 'Language',
  'shell.signOut': 'Sign out',
  'shell.yourAccount': 'Your account',

  // Offline (COOK-23)
  'offline.banner':
    'You’re offline: you can read recipes you’ve opened, but changes won’t save until you’re back online.',
  'offline.title': 'You’re offline',
  'offline.lead': 'This page isn’t saved on this device, but the recipes you’ve opened here are.',
  'offline.saved': 'Saved on this device',
  'offline.untitled': 'Untitled recipe',
  'offline.none':
    'Nothing is saved yet. Open a recipe while you’re online and it’s kept here for reading offline.',
  'offline.retry': 'Try again',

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
  'cookbook.unread': 'Something new since you last looked',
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

  // Meal plan
  'plan.title': 'Meal plan',
  'plan.lead': 'Your meals, and the ones planned together in your cookbooks.',
  'plan.week': 'Week of {range}',
  'plan.previousWeek': 'Previous week',
  'plan.nextWeek': 'Next week',
  'plan.thisWeek': 'This week',
  'plan.today': 'Today',
  'plan.nothingPlanned': 'Nothing planned',
  'plan.empty.title': 'Nothing planned this week',
  'plan.empty.body': 'Open a recipe and choose “Add to plan” to put it on a day.',
  'plan.from': 'From {name}',
  'plan.sharedBy': 'Shared in {name} · planned by {person}',
  'plan.sharedByYou': 'Shared in {name} · planned by you',
  'plan.sharedIn': 'Shared in {name}',
  'plan.filter': 'Show',
  'plan.filter.all': 'All',
  'plan.filter.mine': 'Mine',
  'plan.cooked': 'Cooked',
  'plan.markCooked': 'Cooked it',
  'plan.markCookedLabel': 'Cooked it: {title}, {day}',
  'plan.markingCooked': 'Saving…',
  'plan.loggedToast': 'Added to the cook log',
  'plan.remove': 'Remove {title} from {day}',
  'plan.alreadyLogged': 'Already in the cook log',
  'plan.removedToast': 'Removed from your plan',
  'plan.addWeekToList': 'Add this week’s ingredients to the shopping list',
  'plan.addedToList': {
    one: 'Added {count} ingredient to your shopping list',
    other: 'Added {count} ingredients to your shopping list',
  },
  'plan.listFull': 'The shopping list is full',
  'plan.noIngredients': 'The planned recipes have no ingredients to add',
  'plan.listNotSaved': 'Couldn’t save to your shopping list. Check your connection and try again.',
  'plan.viewList': 'View list',
  'plan.add': 'Add to plan',
  'plan.addTitle': 'Add to your meal plan',
  'plan.addDescription': 'Pick the day you’ll cook {title}.',
  'plan.who': 'Who sees this',
  'plan.who.me': 'Just me',
  'plan.who.cookbook': 'Everyone in {name}',
  'plan.day': 'Day',
  'plan.cancel': 'Cancel',
  'plan.adding': 'Adding…',
  'plan.addedToast': 'Added to your plan',
  'plan.viewPlan': 'View plan',
  'plan.error.gone': 'This isn’t available any more.',
  'plan.error.day': 'Pick a day',
  'plan.error.future': 'You can mark it cooked on the day or after.',
  'plan.error.network': 'Couldn’t save that. Check your connection and try again.',

  // Shopping list (COOK-16, synced in COOK-34)
  'shopping.title': 'Shopping list',
  'shopping.lead':
    'Saved to your account, so it’s on every phone and computer you sign in on. Only you see it.',
  'shopping.emptyTitle': 'Nothing on your list yet',
  'shopping.emptyBody':
    'Open a recipe and choose “Add to shopping list” to put its ingredients here.',
  'shopping.findRecipe': 'Find a recipe',
  'shopping.toBuy': { one: '{count} thing to buy', other: '{count} things to buy' },
  'shopping.allTicked': 'All ticked off',
  'shopping.clearTicked': 'Clear ticked',
  'shopping.clearAll': 'Clear all',
  'shopping.inBasket': 'In the basket',
  'shopping.remove': 'Remove {name}',
  'shopping.clearTitle': 'Clear the whole list?',
  'shopping.clearBody':
    'Every ingredient is removed from your shopping list. This can’t be undone.',
  'shopping.cancel': 'Cancel',
  'shopping.loadFailed': 'Couldn’t load your shopping list. Check your connection and try again.',
  'shopping.retry': 'Try again',
  'shopping.saveFailed':
    'Couldn’t save your last change, so the list is back as it was. Check your connection and try again.',
  'shopping.add': 'Add to shopping list',
  'shopping.adding': 'Adding…',
  'shopping.added': {
    one: 'Added {count} ingredient to your shopping list',
    other: 'Added {count} ingredients to your shopping list',
  },
  'shopping.full': 'The shopping list is full',
  'shopping.noIngredients': 'This recipe has no ingredients to add',
  'shopping.notSaved': 'Couldn’t save to your shopping list. Check your connection and try again.',
  'shopping.viewList': 'View list',

  // Weekly email (COOK-31): the account page switch, the unsubscribe page, the email
  'digest.heading': 'Weekly email',
  'digest.description':
    'Every Sunday morning: the recipes other people added and cooked in the cookbooks you share. Nothing is sent in a quiet week.',
  'digest.on': 'On. It goes to the address you sign in with.',
  'digest.off': 'Off.',
  'digest.turnOn': 'Turn on weekly email',
  'digest.turnOff': 'Turn off weekly email',
  'digest.saving': 'Saving…',
  'digest.error': 'Couldn’t save that. Check your connection and try again.',
  'unsubscribe.title': 'Turn off the weekly email?',
  'unsubscribe.body':
    'You’ll stop getting the weekly email about your cookbooks. You can turn it back on from your account.',
  'unsubscribe.confirm': 'Turn it off',
  'unsubscribe.pending': 'Turning off…',
  'unsubscribe.doneTitle': 'The weekly email is off',
  'unsubscribe.doneBody':
    'You won’t get it any more. To turn it back on, open your account in Cook.',
  'unsubscribe.invalidTitle': 'This link doesn’t work',
  'unsubscribe.invalidBody': 'To turn the weekly email off, open your account in Cook.',
  'unsubscribe.openCook': 'Go to Cook',
  'unsubscribe.error': 'Couldn’t turn it off. Check your connection and try again.',
  'digest.email.subject': 'This week in your cookbooks',
  'digest.email.heading': 'This week in your cookbooks',
  'digest.email.intro':
    'What people added and cooked in the cookbooks you share, over the last week.',
  'digest.email.recipeAdded': '{name} added {recipe}',
  'digest.email.cooked': '{name} cooked {recipe}',
  'digest.email.joined': '{name} joined',
  'digest.email.more': { one: 'and {count} more', other: 'and {count} more' },
  'digest.email.someone': 'Someone',
  'digest.email.open': 'Open Cook',
  'digest.email.why': 'You get this email because you turned it on in your Cook account.',
  'digest.email.unsubscribe': 'Turn it off',

  // Page descriptions
  'meta.description': 'A private cookbook for your family.',
} satisfies Record<string, Message>;

export type MessageKey = keyof typeof en;
