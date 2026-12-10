import type { MessageKey } from './en';
import type { Message } from './types';

/** Russian. A key missing here falls back to English, so a screen can be translated later. */
export const ru: Record<MessageKey, Message> = {
  'ui.close': 'Закрыть',
  'ui.dismiss': 'Скрыть',

  'shell.home': 'Cook, на главную',
  'shell.search': 'Поиск рецептов',
  'shell.shoppingList': 'Список покупок',
  'shell.account': 'Аккаунт',
  'shell.signedInAs': 'Вы вошли как',
  'shell.theme': 'Тема',
  'shell.theme.system': 'Как в системе',
  'shell.theme.light': 'Светлая',
  'shell.theme.dark': 'Тёмная',
  'shell.language': 'Язык',
  'shell.signOut': 'Выйти',
  'shell.yourAccount': 'Ваш аккаунт',

  'role.owner': 'Владелец',
  'role.editor': 'Может редактировать',
  'role.viewer': 'Может смотреть',

  'home.greeting': 'Привет, {name}',
  'home.wantToCook': 'Хочу приготовить',
  'home.seeAll': 'Все',
  'home.prompt': 'Что будем готовить?',
  'home.yourCookbooks': 'Ваши книги',
  'home.sharedWithYou': 'Поделились с вами',
  'home.empty.title': 'Заведите книгу рецептов',
  'home.empty.body':
    'В книге хранятся ваши рецепты. Сделайте одну для семьи, одну для выпечки, одну для экспериментов.',
  'cookbook.recipes': {
    one: '{count} рецепт',
    few: '{count} рецепта',
    many: '{count} рецептов',
    other: '{count} рецепта',
  },
  'cookbook.from': 'От {name}',
  'cookbook.new': 'Новая книга',
  'cookbook.name': 'Название',
  'cookbook.nameHelp': 'Например, «Семейные любимые» или «Выпечка».',
  'cookbook.cancel': 'Отмена',
  'cookbook.create': 'Создать книгу',
  'cookbook.creating': 'Создаём…',

  'signIn.title': 'Вход',
  'signIn.lead': 'Пароль не нужен: мы пришлём ссылку на почту.',
  'signIn.accountDeleted': 'Ваш аккаунт и ваши кулинарные книги удалены.',
  'signIn.expired': 'Ссылка устарела или уже использована. Введите почту, чтобы получить новую.',
  'signIn.email': 'Почта',
  'signIn.submit': 'Прислать ссылку для входа',
  'signIn.sending': 'Отправляем ссылку…',
  'signIn.checkTitle': 'Проверьте почту',
  'signIn.sentBefore': 'Мы отправили ссылку для входа на ',
  'signIn.sentAfter': '. Она сработает один раз в течение 24 часов.',
  'signIn.nothingThere': 'Ничего нет? Загляните в спам или ',
  'signIn.anotherAddress': 'укажите другой адрес',
  'signIn.botBlocked':
    'Проверка «я не робот» не загрузилась. Разрешите challenges.cloudflare.com в блокировщике контента или откройте другой браузер.',
  'signIn.botPending': 'Пройдите проверку «я не робот» выше и попробуйте снова.',

  'welcome.title': 'Добро пожаловать в Cook',
  'welcome.lead': 'Одно дело перед началом.',
  'welcome.name': 'Ваше имя',
  'welcome.nameHelp': 'Семья увидит его вместо вашей почты.',
  'welcome.namePlaceholder': 'например, бабушка Ольга',
  'welcome.continue': 'Продолжить',
  'welcome.saving': 'Сохраняем…',

  'meta.description': 'Закрытая кулинарная книга для вашей семьи.',
};
