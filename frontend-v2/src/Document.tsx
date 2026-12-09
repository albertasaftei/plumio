import type { ParentProps } from "solid-js";
import { HydrationScript } from "@solidjs/web";

export default function Document(props: ParentProps) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#ffffff" />
        <link rel="icon" href="/favicon-primary.svg" />
        <title>Plumio - Solid 2 experiment</title>
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
