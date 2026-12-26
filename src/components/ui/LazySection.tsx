"use client";

import * as React from "react";

export function LazySection({ children, label, id, className = "" }: { children: React.ReactNode; label: string; id?: string; className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!("IntersectionObserver" in window)) { setTimeout(() => setVisible(true), 0); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "360px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div id={id} ref={ref} className={className}>{visible ? children : <div aria-label={`Loading ${label}`} className="animate-pulse rounded-2xl border border-[#e8d5cf] bg-[#fffcf8] p-5"><div className="h-4 w-40 rounded bg-[#f5ebdd]" /><div className="mt-3 h-3 w-64 max-w-full rounded bg-[#f5ebdd]" /><div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><div className="h-24 rounded-xl bg-[#f5ebdd]" /><div className="h-24 rounded-xl bg-[#f5ebdd]" /><div className="hidden h-24 rounded-xl bg-[#f5ebdd] xl:block" /></div></div>}</div>;
}
