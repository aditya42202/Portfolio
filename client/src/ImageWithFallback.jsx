import { useEffect, useState } from "react";

export default function ImageWithFallback({ src, alt, className = "", loading = "lazy", fallback }) {
  const [state, setState] = useState({ src, loaded: false, failed: false });

  useEffect(() => {
    setState({ src, loaded: false, failed: false });
  }, [src]);

  if (!src || state.src !== src || state.failed) return fallback;

  return (
    <span className={`image-frame${state.loaded ? " image-loaded" : ""}`} aria-busy={!state.loaded}>
      {!state.loaded && <span className="image-placeholder" aria-hidden="true" />}
      <img
        className={className}
        src={src}
        alt={alt}
        loading={loading}
        onLoad={() => setState(current => current.src === src ? { ...current, loaded: true } : current)}
        onError={() => setState(current => current.src === src ? { ...current, failed: true } : current)}
      />
    </span>
  );
}
