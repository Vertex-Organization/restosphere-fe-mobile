import type { DraftItem } from "@/features/orders/types";
import type { WaiterCommand } from "@/features/waiter/types";

export type DraftEdit = {
  draft: DraftItem;
  temporary: boolean;
  quantity: number;
  note: string;
};

export function projectDrafts(drafts: DraftItem[], edits: Iterable<DraftEdit>) {
  const projected = new Map(drafts.map((draft) => [draft.id, draft]));
  for (const { draft, temporary, quantity, note } of edits) {
    if (quantity === 0) projected.delete(draft.id);
    else if (temporary || projected.has(draft.id))
      projected.set(draft.id, { ...draft, quantity, note });
  }
  return [...projected.values()];
}

export function draftCommand(edit: DraftEdit, drafts: DraftItem[]): WaiterCommand | undefined {
  const { draft, temporary, quantity, note } = edit;
  const { id: draftId, sessionId, menuItemId } = draft;
  if (temporary) return quantity > 0 ? { type: "add-draft", sessionId, menuItemId } : undefined;

  const saved = drafts.find((item) => item.id === draftId);
  if (!quantity) return saved ? { type: "remove-draft", sessionId, draftId } : undefined;
  if (!saved || saved.quantity !== quantity || saved.note !== note)
    return { type: "edit-draft", sessionId, draftId, quantity, note };
}
