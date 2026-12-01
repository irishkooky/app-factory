import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ActionIcon, Affix, Box, Text } from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";

const FAB = 58;
const ACTION = 54;
const GAP = 18;
const SHOOT_BOTTOM = FAB + GAP;
const CHOOSE_BOTTOM = SHOOT_BOTTOM + ACTION + GAP;
const SHOOT_RISE = SHOOT_BOTTOM + ACTION / 2 - FAB / 2;
const CHOOSE_RISE = CHOOSE_BOTTOM + ACTION / 2 - FAB / 2;
const MOTION = "transform 920ms linear, opacity 320ms linear";

const hiddenInput: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  opacity: 0,
  pointerEvents: "none",
};

const labelStyle: CSSProperties = {
  position: "absolute",
  right: "calc(100% + 10px)",
  top: "50%",
  transform: "translateY(-50%)",
  background: "#fff",
  color: "#212529",
  fontSize: 13,
  fontWeight: 700,
  lineHeight: 1,
  letterSpacing: "0.04em",
  padding: "6px 8px",
  borderRadius: 999,
  boxShadow: "0 4px 12px rgba(33, 37, 41, 0.16)",
  whiteSpace: "nowrap",
};

export interface PhotoSpeedDialProps {
  onPhoto: (event: ChangeEvent<HTMLInputElement>) => void;
  busy?: boolean;
}

export function PhotoSpeedDial({ onPhoto, busy = false }: PhotoSpeedDialProps) {
  const [open, setOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const shootRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
  }

  function pick(source: "shoot" | "choose") {
    if (!open) return;
    setOpen(false);
    const input = source === "shoot" ? shootRef.current : chooseRef.current;
    input?.click();
  }

  const transition = reduceMotion ? "none" : MOTION;

  return (
    <>
      <style>{`
        @media (prefers-reduced-motion: reduce) {
          .sake-photo-dial-motion { transition: none !important; }
        }
      `}</style>
      <input
        ref={shootRef}
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        aria-hidden="true"
        data-photo-input="shoot"
        onChange={onPhoto}
        style={hiddenInput}
      />
      <input
        ref={chooseRef}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        data-photo-input="choose"
        onChange={onPhoto}
        style={hiddenInput}
      />
      {open ? (
        <div
          data-photo-backdrop
          onClick={close}
          style={{ position: "fixed", inset: 0, zIndex: 199, background: "transparent" }}
        />
      ) : null}
      <Affix position={{ bottom: 24, right: 20 }}>
        <Box w={FAB} h={FAB} pos="relative" style={{ overflow: "visible" }}>
          <ActionButton
            label="選ぶ"
            bottom={CHOOSE_BOTTOM}
            rise={CHOOSE_RISE}
            open={open}
            transition={transition}
            zIndex={1}
            onClick={() => pick("choose")}
            icon={<FolderIcon />}
          />
          <ActionButton
            label="撮る"
            bottom={SHOOT_BOTTOM}
            rise={SHOOT_RISE}
            open={open}
            transition={transition}
            zIndex={2}
            onClick={() => pick("shoot")}
            icon={<CameraIcon />}
          />
          <ActionIcon
            size={FAB}
            radius="xl"
            variant="filled"
            color="grape"
            type="button"
            aria-label={open ? "閉じる" : "写真を追加"}
            aria-expanded={open}
            loading={busy}
            style={{ position: "relative", zIndex: 3 }}
            onClick={() => setOpen((value) => !value)}
          >
            <Text
              size="xl"
              c="white"
              lh={1}
              className="sake-photo-dial-motion"
              style={{
                display: "block",
                transform: open ? "rotate(45deg)" : "rotate(0deg)",
                transition: reduceMotion ? "none" : "transform 920ms linear",
              }}
            >
              ＋
            </Text>
          </ActionIcon>
        </Box>
      </Affix>
    </>
  );
}

function ActionButton({
  label,
  bottom,
  rise,
  open,
  transition,
  zIndex,
  onClick,
  icon,
}: {
  label: string;
  bottom: number;
  rise: number;
  open: boolean;
  transition: string;
  zIndex: number;
  onClick: () => void;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      className="sake-photo-dial-motion"
      aria-hidden={open ? undefined : true}
      tabIndex={open ? 0 : -1}
      inert={open ? undefined : true}
      onClick={onClick}
      style={{
        position: "absolute",
        left: "50%",
        bottom,
        zIndex,
        width: ACTION,
        height: ACTION,
        marginLeft: -ACTION / 2,
        border: "none",
        padding: 0,
        borderRadius: 999,
        background: "var(--mantine-color-grape-filled)",
        color: "#fff",
        boxShadow: "0 8px 18px rgba(33, 37, 41, 0.28)",
        display: "grid",
        placeItems: "center",
        fontFamily: "inherit",
        cursor: "pointer",
        pointerEvents: open ? "auto" : "none",
        opacity: open ? 1 : 0,
        transform: open ? "translateY(0) scale(1)" : `translateY(${rise}px) scale(0.22)`,
        transition,
      }}
    >
      <span style={labelStyle}>{label}</span>
      {icon}
    </button>
  );
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <path
        d="M8.1 7.4 9.2 5.8A1.4 1.4 0 0 1 10.4 5h3.2a1.4 1.4 0 0 1 1.2.8l1.1 1.6H18a1.8 1.8 0 0 1 1.8 1.8v7.6A1.8 1.8 0 0 1 18 18.6H6A1.8 1.8 0 0 1 4.2 16.8V9.2A1.8 1.8 0 0 1 6 7.4h2.1Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12.8" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <path
        d="M3.6 8.4V17.4a1.7 1.7 0 0 0 1.7 1.7h13.4a1.7 1.7 0 0 0 1.7-1.7V9.6a1.7 1.7 0 0 0-1.7-1.7h-6.3L10.8 6.2H5.3a1.7 1.7 0 0 0-1.7 1.7v.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
