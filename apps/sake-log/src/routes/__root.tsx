import "@mantine/core/styles.css";

import type { ReactNode } from "react";
import { Outlet, createRootRoute, HeadContent, Scripts, useMatch } from "@tanstack/react-router";
import { GalleryPage } from "./index";
import { ColorSchemeScript, MantineProvider, mantineHtmlProps } from "@mantine/core";
import { theme } from "../theme";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        title: "日本酒ログ | sake-log",
      },
    ],
  }),
  component: RootComponent,
});

function RootComponent() {
  const entryMatch = useMatch({ from: "/entry/$entryId", shouldThrow: false });
  const indexMatch = useMatch({ from: "/", shouldThrow: false });
  const showGallery = Boolean(indexMatch || entryMatch);

  return (
    <RootDocument>
      {showGallery ? <GalleryPage detailEntryId={entryMatch?.params.entryId} /> : null}
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ja" {...mantineHtmlProps}>
      <head>
        <ColorSchemeScript />
        <HeadContent />
      </head>
      <body>
        <MantineProvider theme={theme}>{children}</MantineProvider>
        <Scripts />
      </body>
    </html>
  );
}
