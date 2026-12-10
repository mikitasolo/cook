/** What a person types to delete their account (COOK-22). */
export const DELETE_ACCOUNT_PHRASE = 'delete my account';

/** Spaces and letter case don't matter; the words do. */
export function confirmsAccountDeletion(typed: string): boolean {
  return typed.replace(/\s+/g, ' ').trim().toLocaleLowerCase() === DELETE_ACCOUNT_PHRASE;
}
