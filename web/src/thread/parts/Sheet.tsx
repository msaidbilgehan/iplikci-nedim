// A sheet over the page for one job: adding documents, asking before what cannot be taken back. Radix keeps the focus
// inside; the page behind is inert and does not scroll (components/ui/Dialog.tsx says why not with Radix's own overlay).

import * as Dialog from "@radix-ui/react-dialog";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";

import { inertBehind, useScrollHeld } from "../../components/ui/Dialog";
import { Icon } from "./Icon";

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  broad?: boolean; // more to read than a question
}

export function Sheet({ title, onClose, children, broad = false }: SheetProps) {
  const { t } = useTranslation();
  const head = useRef<HTMLHeadingElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);
  useScrollHeld(true);
  return (
    <Dialog.Root open onOpenChange={(isOpen) => (isOpen ? undefined : onClose())}>
      <Dialog.Portal>
        <div aria-hidden="true" className="behind" />
        <Dialog.Content
          ref={inertBehind}
          className={broad ? "sheet broad" : "sheet"}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            cameFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            event.preventDefault();
            head.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // What opened it may have gone with its menu: the page has the focus then, not nothing.
            const place = cameFrom.current;
            const isThere = place !== null && place !== document.body && place.isConnected;
            (isThere ? place : document.getElementById("main"))?.focus({ preventScroll: true });
          }}
        >
          <div className="sheet-in">
            <header>
              <Dialog.Title ref={head} tabIndex={-1}>
                {title}
              </Dialog.Title>
              <Dialog.Close className="button square" aria-label={t("close")}>
                <Icon name="close" />
              </Dialog.Close>
            </header>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
