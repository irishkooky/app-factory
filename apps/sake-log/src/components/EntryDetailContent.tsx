import {
  Badge,
  Button,
  Group,
  Image,
  Paper,
  Rating,
  Stack,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { DrynessScale } from "./DrynessScale";
import { ProductCard } from "./ProductCard";
import { canRetryAnalysis } from "../lib/analysis-state";
import type { Dryness, SakeRecord } from "../lib/types";

export interface EntryDetailHandlers {
  onRating: (value: number) => void;
  onDryness: (step: Dryness) => void;
  onMemoChange: (value: string) => void;
  onMemoBlur: (value: string) => void;
  onMemoFocus: () => void;
  onRetryAnalysis: () => void;
  onDelete: () => void;
}

interface EntryDetailContentProps {
  record: SakeRecord;
  memo: string;
  imageUrl: string | null;
  handlers: EntryDetailHandlers;
  showHeading?: boolean;
}

export function EntryDetailContent({
  record,
  memo,
  imageUrl,
  handlers,
  showHeading = true,
}: EntryDetailContentProps) {
  const { label } = record;
  const listing = record.productListing ?? null;

  return (
    <Stack gap="md">
      {showHeading ? (
        <Group justify="space-between">
          <Title order={3}>詳細</Title>
        </Group>
      ) : null}

      {imageUrl ? (
        <Image src={imageUrl} alt={label.brandName || "ラベル写真"} radius="md" fit="contain" />
      ) : null}

      <Stack gap={4} align="flex-start">
        <Text size="sm">おいしかった？</Text>
        <Rating
          value={record.rating ?? 0}
          onChange={(value) => handlers.onRating(value)}
          size="lg"
        />
      </Stack>

      <DrynessScale value={record.dryness} onChange={(step) => handlers.onDryness(step)} />

      <Textarea
        label="感想"
        autosize
        minRows={1}
        maxRows={3}
        value={memo}
        onChange={(event) => handlers.onMemoChange(event.currentTarget.value)}
        onFocus={handlers.onMemoFocus}
        onBlur={(event) => handlers.onMemoBlur(event.currentTarget.value)}
      />

      {record.analysisStatus === "pending" ? (
        <Text size="sm" c="dimmed">
          AI解析中…
        </Text>
      ) : null}

      {record.analysisStatus === "done" ? (
        <Paper withBorder radius="md" p="sm">
          <Stack gap={4}>
            <Text component="h2" lh={1.25} style={{ margin: 0, overflowWrap: "anywhere" }}>
              <Text span fw={700} size="lg" lh={1.25}>
                {label.brandName || "銘柄名なし"}
              </Text>
              {label.brewery ? (
                <Text span size="sm" c="dimmed" fw={500} lh={1.25}>
                  {" "}
                  {label.brewery}
                </Text>
              ) : null}
            </Text>
            <Group gap={6}>
              {label.classification ? (
                <Badge tt="none" variant="light" color="grape">
                  {label.classification}
                </Badge>
              ) : null}
              {label.variant ? (
                <Badge tt="none" variant="light" color="indigo">
                  {label.variant}
                </Badge>
              ) : null}
              {label.region ? (
                <Badge tt="none" variant="light" color="gray">
                  {label.region}
                </Badge>
              ) : null}
            </Group>
            {listing ? (
              <ProductCard listing={listing} tasteHints={label.tasteHints} />
            ) : label.tasteHints ? (
              <Text size="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>
                {label.tasteHints}
              </Text>
            ) : null}
          </Stack>
        </Paper>
      ) : null}

      {canRetryAnalysis(record.analysisStatus) ? (
        <Stack gap={6}>
          <Text size="sm" c="dimmed">
            {record.analysisError || "解析できませんでした"}
          </Text>
          <Button variant="subtle" size="compact-sm" onClick={handlers.onRetryAnalysis}>
            解析を再試行
          </Button>
        </Stack>
      ) : null}

      <Button color="red" variant="outline" onClick={handlers.onDelete}>
        削除
      </Button>
    </Stack>
  );
}
