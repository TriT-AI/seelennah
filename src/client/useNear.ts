import { type RefObject, useEffect, useRef, useState } from "react";

/** `true` từ lúc phần tử sắp cuộn tới, để mở app không kéo về cả chục tệp cũ. */
export function useNear(): [RefObject<HTMLDivElement | null>, boolean] {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => { if (entry!.isIntersecting) setNear(true); }, { rootMargin: "300px" });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return [box, near];
}
