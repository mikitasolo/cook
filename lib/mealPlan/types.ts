import type { CalendarDate } from '@/lib/calendarDate';
import type { IngredientLine } from '@/lib/recipes/types';

/** One recipe on a day of the plan the caller sees, as the week view shows it. */
export interface PlanEntry {
  id: string;
  day: CalendarDate;
  /** Already turned into a cook log entry. */
  cooked: boolean;
  recipeId: string;
  title: string;
  /** The recipe's cookbook (and, for a shared entry, the one it's shared with). */
  cookbookId: string;
  cookbookName: string;
  ingredients: IngredientLine[];
  /** Shared with everyone who can open the cookbook; otherwise private to its planner. */
  shared: boolean;
  /** The caller planned it. */
  mine: boolean;
  /**
   * Who planned a shared entry someone else added, by display name (never an
   * email); null for your own, or when they have no name.
   */
  plannedBy: string | null;
  /** The caller may take it off the plan: their own, or any shared one in a cookbook they own. */
  canRemove: boolean;
}
