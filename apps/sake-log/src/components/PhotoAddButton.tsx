import { useRef, type ChangeEvent, type CSSProperties } from "react";
import { ActionIcon, Affix, Text } from "@mantine/core";

const hiddenInput: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  opacity: 0,
  pointerEvents: "none",
};

export interface PhotoAddButtonProps {
  onPhoto: (event: ChangeEvent<HTMLInputElement>) => void;
  busy?: boolean;
}

export function PhotoAddButton({ onPhoto, busy = false }: PhotoAddButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        tabIndex={-1}
        onChange={onPhoto}
        style={hiddenInput}
      />
      <Affix position={{ bottom: 24, right: 20 }}>
        <ActionIcon
          size={58}
          radius="xl"
          variant="filled"
          color="grape"
          type="button"
          aria-label="写真を追加"
          loading={busy}
          onClick={() => inputRef.current?.click()}
        >
          <Text size="xl" c="white" lh={1}>
            ＋
          </Text>
        </ActionIcon>
      </Affix>
    </>
  );
}
