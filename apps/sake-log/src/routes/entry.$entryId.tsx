import { createFileRoute } from "@tanstack/react-router";

/** URL は /entry/$entryId のまま。表示はルートの Gallery + EntryDetailModal が担当 */
export const Route = createFileRoute("/entry/$entryId")({
  component: () => null,
});
