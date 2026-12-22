import { normalizeCoverCrop } from '../types';
import type { CoverCrop } from '../types';

interface CoverImageProps {
  src: string;
  alt: string;
  crop?: CoverCrop;
  title?: string;
  className?: string;
  imgClassName?: string;
  fallbackClassName?: string;
}

export function CoverImage({
  src,
  alt,
  crop,
  title,
  className = '',
  imgClassName = '',
  fallbackClassName = '',
}: CoverImageProps) {
  const safeCrop = normalizeCoverCrop(crop);

  if (!src) {
    return (
      <div
        className={`flex h-full w-full flex-col justify-end bg-gradient-to-br from-slate-800 via-teal-950 to-slate-900 p-5 text-white ${fallbackClassName} ${className}`}
      >
        {title && (
          <span className="font-display text-xl font-semibold leading-snug text-balance">
            {title}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`relative h-full w-full overflow-hidden ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        draggable={false}
        style={{
          objectPosition: `${safeCrop.x}% ${safeCrop.y}%`,
          transformOrigin: `${safeCrop.x}% ${safeCrop.y}%`,
          transform: safeCrop.zoom > 1 ? `scale(${safeCrop.zoom})` : undefined,
        }}
        className={`h-full w-full select-none object-cover ${imgClassName}`}
      />
    </div>
  );
}
