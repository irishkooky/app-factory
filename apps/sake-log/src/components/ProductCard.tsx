import { useState } from "react";
import { Anchor, Box, Divider, Group, Image, Stack, Text } from "@mantine/core";
import type { ProductListing } from "../lib/types";
import { YahooWebServiceCredit } from "./YahooWebServiceCredit";

interface ProductCardProps {
  listing: ProductListing;
}

/** 銘柄カードの下半分。サムネイルが壊れたときは商品ブロックごと出さない。 */
export function ProductCard({ listing }: ProductCardProps) {
  const [thumbOk, setThumbOk] = useState(true);
  if (!thumbOk) return null;

  return (
    <Stack gap="xs">
      <Divider />
      <Group gap="sm" wrap="nowrap" align="flex-start">
        <Box w={72} h={72} style={{ flexShrink: 0 }}>
          <Image
            src={listing.thumbnailUrl}
            alt=""
            radius="sm"
            w={72}
            h={72}
            fit="cover"
            onError={() => setThumbOk(false)}
          />
        </Box>
        <Stack gap={4} style={{ minWidth: 0, flex: 1 }}>
          <Text size="sm" fw={600} lineClamp={2}>
            {listing.name}
          </Text>
          <Anchor href={listing.pageUrl} target="_blank" rel="noopener noreferrer" size="xs">
            商品ページを見る
          </Anchor>
        </Stack>
      </Group>
      <YahooWebServiceCredit />
    </Stack>
  );
}
