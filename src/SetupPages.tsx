import { ChevronRight } from "lucide-react";
import { Button } from "./Controls";

export function SetupPages<T extends string>({
  title,
  pages,
  labels,
  current,
  blocked,
  move,
}: {
  title: string;
  pages: readonly T[];
  labels: Record<T, string>;
  current: T;
  blocked: boolean;
  move: (page: T) => void;
}) {
  return (
    <nav className="setup-pages" aria-label={title}>
      {pages.map((page, i) => (
        <span key={page}>
          {i > 0 && <ChevronRight aria-hidden />}
          <Button
            type="button"
            className="text-action"
            aria-current={page === current ? "step" : undefined}
            disabled={blocked}
            onClick={() => page !== current && move(page)}
          >
            {labels[page]}
          </Button>
        </span>
      ))}
    </nav>
  );
}
