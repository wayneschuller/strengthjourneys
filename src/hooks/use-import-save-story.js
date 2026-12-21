import { useMemo } from "react";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { buildImportSaveStory } from "@/lib/import/import-save-story";

/**
 * The words for an imported history waiting to be saved, or null when there
 * is no preview or it is too small to talk about (see buildImportSaveStory).
 * The preview lives in sessionStorage, so this still answers after the
 * Google round trip in the same tab.
 */
export function useImportSaveStory() {
  const { dataSource, parsedData, importedFormatId, importedFormatName } =
    useUserLiftingData() || {};

  return useMemo(() => {
    if (dataSource !== "import") return null;
    return buildImportSaveStory({
      entries: parsedData,
      formatId: importedFormatId,
      formatName: importedFormatName,
    });
  }, [dataSource, parsedData, importedFormatId, importedFormatName]);
}
