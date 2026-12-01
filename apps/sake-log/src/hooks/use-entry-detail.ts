import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { canRetryAnalysis } from "../lib/analysis-state";
import { deleteSakeRecord, getSakeRecord, updateSakeRecord } from "../lib/db";
import { isUntriedProductListing } from "../lib/db-record";
import { ensureProductListing } from "../lib/product-lookup-client";
import { startLabelAnalysis, subscribeSakeChanges } from "../lib/run-analysis";
import type { Dryness, SakeRecord } from "../lib/types";

export function useEntryDetail(entryId: string | undefined, onClose: () => void) {
  const navigate = useNavigate();
  const [record, setRecord] = useState<SakeRecord | null>(null);
  const [memo, setMemo] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(entryId));
  const [missing, setMissing] = useState(false);
  const recordRef = useRef(record);
  const memoFocused = useRef(false);
  const memoWriting = useRef(false);
  const seenEntryId = useRef(entryId);
  recordRef.current = record;
  if (seenEntryId.current !== entryId) {
    seenEntryId.current = entryId;
    memoFocused.current = false;
    memoWriting.current = false;
  }

  const load = useCallback(async () => {
    if (!entryId) {
      setRecord(null);
      setMissing(false);
      setLoading(false);
      setMemo("");
      return;
    }
    setLoading(true);
    const data = await getSakeRecord(entryId);
    setRecord(data);
    setMissing(!data);
    setLoading(false);
    if (!data) {
      setMemo("");
      return;
    }
    if (!memoFocused.current && !memoWriting.current) setMemo(data.memo);
    if (isUntriedProductListing(data.productListing) && data.analysisStatus === "done") {
      void ensureProductListing(data.id);
    }
  }, [entryId]);

  useEffect(() => {
    void load();
    if (!entryId) return;
    return subscribeSakeChanges(() => {
      void load();
    });
  }, [entryId, load]);

  useEffect(() => {
    if (!record || record.analysisStatus !== "pending") return;
    void startLabelAnalysis(record.id);
  }, [record]);

  const imageBlob = record?.image;
  useEffect(() => {
    if (!imageBlob) {
      setImageUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageBlob);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageBlob]);

  async function changeRating(value: number) {
    const current = recordRef.current;
    if (!current) return;
    if (!Number.isInteger(value) || value < 1 || value > 5) return;
    setRecord({ ...current, rating: value });
    await updateSakeRecord(current.id, { rating: value });
  }

  async function changeDryness(step: Dryness) {
    const current = recordRef.current;
    if (!current) return;
    const dryness = current.dryness === step ? null : step;
    setRecord({ ...current, dryness });
    await updateSakeRecord(current.id, { dryness });
  }

  async function saveMemo(raw: string) {
    const current = recordRef.current;
    if (!current) return;
    const next = raw.trim();
    setMemo(next);
    if (next === current.memo) return;
    memoWriting.current = true;
    setRecord({ ...current, memo: next });
    try {
      await updateSakeRecord(current.id, { memo: next });
    } finally {
      memoWriting.current = false;
    }
  }

  async function remove() {
    const current = recordRef.current;
    if (!current) return;
    if (!window.confirm("この記録を削除しますか？")) return;
    await deleteSakeRecord(current.id);
    onClose();
    await navigate({ to: "/" });
  }

  return {
    record,
    memo,
    imageUrl,
    loading,
    missing,
    handlers: {
      onRating: (value: number) => void changeRating(value),
      onDryness: (step: Dryness) => void changeDryness(step),
      onMemoChange: setMemo,
      onMemoBlur: (value: string) => void saveMemo(value),
      onMemoFocus: () => {
        memoFocused.current = true;
      },
      onRetryAnalysis: () => {
        const current = recordRef.current;
        if (!current || !canRetryAnalysis(current.analysisStatus)) return;
        void startLabelAnalysis(current.id);
      },
      onDelete: () => void remove(),
    },
  };
}
