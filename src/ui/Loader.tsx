"use client";
import dynamic from "next/dynamic";

const Demo = dynamic(() => import("./Demo"), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen items-center justify-center">
      <p className="fg3 text-sm">Loading the Baranj model…</p>
    </div>
  ),
});

export default function Loader() {
  return <Demo />;
}
