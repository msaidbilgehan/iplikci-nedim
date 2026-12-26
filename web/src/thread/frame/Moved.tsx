// Where the older interface's pages went when they are no page here: a tab of one (?bolum=…) is a page or a setting of
// its own, a line of the settings a link names (?acik=…) is on Ayarlar, and adding documents is a sheet over them.

import { type ReactNode, useEffect } from "react";
import { Navigate, useSearchParams } from "react-router";

import { addDocument } from "./AddSheet";

interface PartsProps {
  now: Readonly<Record<string, string>>; // a part's name in the address: the address it has now
  children: ReactNode; // the page, for every other part
}

export function Parts({ now, children }: PartsProps) {
  const [params] = useSearchParams();
  const to = now[params.get("bolum") ?? params.get("acik") ?? ""];
  return to ? <Navigate replace to={to} /> : children;
}

export function AddHere() {
  useEffect(addDocument, []);
  return <Navigate replace to="/belgeler" />;
}
