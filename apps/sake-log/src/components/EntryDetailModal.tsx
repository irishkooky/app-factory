import { Button, Loader, Modal, Stack, Text } from "@mantine/core";
import { EntryDetailContent } from "./EntryDetailContent";
import { useEntryDetail } from "../hooks/use-entry-detail";

interface EntryDetailModalProps {
  entryId: string;
  opened: boolean;
  onClose: () => void;
}

export function EntryDetailModal({ entryId, opened, onClose }: EntryDetailModalProps) {
  const detail = useEntryDetail(opened ? entryId : undefined, onClose);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      centered
      size="sm"
      yOffset="0.5rem"
      xOffset="0.5rem"
      withCloseButton
      closeButtonProps={{ "aria-label": "戻る" }}
      title="詳細"
      styles={{
        content: {
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          maxHeight: "100dvh",
        },
        body: {
          overflowY: "auto",
          flex: "1 1 auto",
          minHeight: 0,
        },
      }}
    >
      {detail.loading ? (
        <Loader mx="auto" mt="xl" />
      ) : detail.missing || !detail.record ? (
        <Stack>
          <Text>記録が見つかりません</Text>
          <Button variant="light" onClick={onClose}>
            一覧へ戻る
          </Button>
        </Stack>
      ) : (
        <EntryDetailContent
          record={detail.record}
          memo={detail.memo}
          imageUrl={detail.imageUrl}
          handlers={detail.handlers}
          showHeading={false}
        />
      )}
    </Modal>
  );
}
