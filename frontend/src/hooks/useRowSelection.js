import { useState, useCallback, useRef } from "react";

export function useRowSelection() {
  const [selectedIds, setSelectedIds] = useState([]);
  const lastClickedIndexRef = useRef(null);

  const toggleRow = useCallback((id, index, orderedIds, shiftKey = false) => {
    setSelectedIds((prev) => {
      const prevSet = new Set(prev);

      if (shiftKey && lastClickedIndexRef.current !== null && Array.isArray(orderedIds)) {
        const start = Math.min(lastClickedIndexRef.current, index);
        const end = Math.max(lastClickedIndexRef.current, index);
        const shouldSelect = !prevSet.has(id);
        for (let i = start; i <= end; i++) {
          const targetId = orderedIds[i];
          if (targetId !== undefined) {
            if (shouldSelect) prevSet.add(targetId);
            else prevSet.delete(targetId);
          }
        }
        lastClickedIndexRef.current = index;
        return Array.from(prevSet);
      }

      if (prevSet.has(id)) {
        prevSet.delete(id);
      } else {
        prevSet.add(id);
      }
      lastClickedIndexRef.current = index;
      return Array.from(prevSet);
    });
  }, []);

  const toggleAll = useCallback((orderedIds) => {
    setSelectedIds((prev) => {
      if (!orderedIds || orderedIds.length === 0) return [];
      const prevSet = new Set(prev);
      const allSelected = orderedIds.every((id) => prevSet.has(id));
      if (allSelected) {
        orderedIds.forEach((id) => prevSet.delete(id));
      } else {
        orderedIds.forEach((id) => prevSet.add(id));
      }
      return Array.from(prevSet);
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
    lastClickedIndexRef.current = null;
  }, []);

  return {
    selectedIds,
    selectedSet: new Set(selectedIds),
    toggleRow,
    toggleAll,
    clearSelection,
  };
}
