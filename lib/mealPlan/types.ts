import type { CalendarDate } from '@/lib/calendarDate';
import type { IngredientLine } from '@/lib/recipes/types';

/** One recipe on a day of the caller's own meal plan, as the week view shows it. */
export interface PlanEntry {
  id: string;
  day: CalendarDate;
  /** Already turned into a cook log entry. */
  cooked: boolean;
  recipeId: string;
  title: string;
  cookbookName: string;
  ingredients: IngredientLine[];
}
