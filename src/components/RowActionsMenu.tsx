import React, { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

export interface RowActionItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  dividerBefore?: boolean;
  disabled?: boolean;
}

interface RowActionsMenuProps {
  items: RowActionItem[];
  ariaLabel?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  right: number;
}

const RowActionsMenu: React.FC<RowActionsMenuProps> = ({
  items,
  ariaLabel = "More actions",
}) => {
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isOpen = menuPos !== null;

  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (buttonRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      setMenuPos(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuPos(null);
      }
    };

    const handleRepositionClose = () => setMenuPos(null);

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleRepositionClose, true);
    window.addEventListener("resize", handleRepositionClose);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleRepositionClose, true);
      window.removeEventListener("resize", handleRepositionClose);
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (isOpen) {
      setMenuPos(null);
      return;
    }

    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;

    const estimatedHeight = items.length * 36 + 16;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const right = Math.max(8, window.innerWidth - rect.right);

    setMenuPos(
      openUpward
        ? { bottom: window.innerHeight - rect.top + 6, right }
        : { top: rect.bottom + 6, right }
    );
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors ${
          isOpen
            ? "border-gray-300 bg-gray-100 text-gray-900"
            : "border-gray-200 bg-white text-gray-500 hover:text-gray-900 hover:border-gray-300 hover:bg-gray-50"
        }`}
      >
        <MoreHorizontal size={15} />
      </button>

      {menuPos && (
        <div
          ref={menuRef}
          role="menu"
          style={{
            position: "fixed",
            top: menuPos.top,
            bottom: menuPos.bottom,
            right: menuPos.right,
          }}
          className="z-[80] w-48 rounded-xl border border-gray-200 bg-white py-1.5 shadow-xl text-left"
        >
          {items.map((item, idx) => (
            <React.Fragment key={`${item.label}-${idx}`}>
              {item.dividerBefore && <div className="my-1 border-t border-gray-100" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setMenuPos(null);
                  item.onClick();
                }}
                className={`w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  item.danger
                    ? "text-red-600 hover:bg-red-50"
                    : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                {item.icon && (
                  <span
                    className={`shrink-0 ${
                      item.danger ? "text-red-500" : "text-gray-400"
                    }`}
                  >
                    {item.icon}
                  </span>
                )}
                <span className="truncate">{item.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </>
  );
};

export default RowActionsMenu;
