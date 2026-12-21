// Fine-grained training choices live behind Advanced in the shared coach dialog.
import { Checkbox } from "@/components/ui/checkbox";
import { TRAINING_SECTIONS } from "@/lib/ai/coach-sharing";

export function LiftingDataCard({ options, onChange }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-3 text-sm font-medium">Training summary</legend>
      {Object.entries(TRAINING_SECTIONS).map(([key, label]) => (
        <label
          key={key}
          className="flex cursor-pointer items-center gap-3 text-sm"
        >
          <Checkbox
            checked={options[key]}
            onCheckedChange={(checked) => onChange({ [key]: checked })}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
