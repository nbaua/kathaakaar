import { AI_AUTO_MODEL, AI_MODELS, AUTO_MODEL_ID } from '../types';
import type { OpenRouterModelOption } from '../types';

interface ModelSelectProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  openRouterModels: OpenRouterModelOption[];
  className?: string;
}

export function ModelSelect({
  id,
  value,
  onChange,
  openRouterModels,
  className = '',
}: ModelSelectProps) {
  const knownIds = new Set([
    AUTO_MODEL_ID,
    ...AI_MODELS.map((m) => m.id),
    ...openRouterModels.map((m) => m.id),
  ]);
  const safeValue = knownIds.has(value) ? value : AUTO_MODEL_ID;

  return (
    <select
      id={id}
      value={safeValue}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      <optgroup label="Automatic">
        <option value={AI_AUTO_MODEL.id}>
          {AI_AUTO_MODEL.label}
        </option>
      </optgroup>
      <optgroup label="Built-in Free (Gemini)">
        {AI_MODELS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </optgroup>
      {openRouterModels.length > 0 && (
        <optgroup label="OpenRouter (Free)">
          {openRouterModels.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} (Free)
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}
