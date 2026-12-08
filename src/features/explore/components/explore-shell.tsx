import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { contactLink, searchDefaults } from "@/features/explore/domain/inventory";
import { useDemo } from "@/features/explore/state/demo-state";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowRight,
  BriefcaseBusiness,
  Heart,
  MapPin,
  Menu,
  MessageCircle,
  Search,
} from "lucide-react";
import { type ReactNode, useState } from "react";

export function ExploreShell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { state, storageError } = useDemo();
  const [menu, setMenu] = useState(false);
  const [support, setSupport] = useState(false);
  return (
    <>
      <div className="demo-banner">A home for everything life brings next.</div>
      <header className="site-header">
        <div className="page-width header-inner">
          <Link to="/" className="wordmark" aria-label="xplore by Gharpayy home">
            <span>
              xplore<span className="brand-dot">.</span>
            </span>
            <small>BY GHARPAYY</small>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            <Button
              asChild
              variant="ghost"
              className={path === "/" || path === "/explore" ? "nav-active" : ""}
            >
              <Link to="/">Discover stays</Link>
            </Button>
            <Button asChild variant="ghost" className={path === "/relocate" ? "nav-active" : ""}>
              <Link to="/relocate">Your first 14 days</Link>
            </Button>
            <Button asChild variant="ghost" className={path === "/companies" ? "nav-active" : ""}>
              <Link to="/companies">For companies</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link to="/explore/for-owners">
                List your space <ArrowRight />
              </Link>
            </Button>
          </nav>
          <div className="header-actions">
            <span className="city-label">
              <MapPin size={14} /> Bengaluru
            </span>
            <Button variant="ghost" size="icon" asChild title="Saved stays">
              <Link to="/explore/saved" aria-label={`Saved stays (${state.saved.length})`}>
                <Heart />
              </Link>
            </Button>
            <Button variant="outline" className="desktop-only" asChild>
              <Link to="/explore/trips">
                <BriefcaseBusiness /> My trips
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="mobile-only"
              onClick={() => setMenu(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </Button>
          </div>
        </div>
      </header>
      {storageError && (
        <p className="page-width notice" role="status">
          Your browser can’t save your plan. Selections will last only while this page stays open.
        </p>
      )}
      <main>{children}</main>
      <footer className="footer page-width">
        <div>
          <Link to="/" className="footer-brand">
            xplore. <small>by Gharpayy</small>
          </Link>
          <p>A home for everything life brings next.</p>
        </div>
        <div className="footer-links">
          <Button variant="link" asChild>
            <a
              href={contactLink(undefined, undefined, "Support enquiry")}
              target="_blank"
              rel="noopener noreferrer"
            >
              Help & messages
            </a>
          </Button>
          <Button asChild variant="link">
            <Link to="/relocate">Relocation</Link>
          </Button>
          <Button asChild variant="link">
            <Link to="/companies">For companies</Link>
          </Button>
          <Button asChild variant="link">
            <Link to="/explore/corporate">Project teams</Link>
          </Button>
          <Button asChild variant="link">
            <Link to="/explore/for-owners">For owners</Link>
          </Button>
        </div>
        <p className="fine-print">
          Rates and availability confirmed for your dates. Public monthly PG guidance is not an
          exact xplore quote. Plans saved here are not sent to Gharpayy.
        </p>
      </footer>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        <Link to="/" data-active={path === "/" || path === "/explore"}>
          <Search />
          <span>xplore</span>
        </Link>
        <Link to="/explore/saved" data-active={path.includes("/saved")}>
          <Heart />
          <span>Saved</span>
        </Link>
        <Link to="/explore/trips" data-active={path.includes("/trips")}>
          <BriefcaseBusiness />
          <span>Trips</span>
        </Link>
        <Button variant="ghost" asChild>
          <a
            href={contactLink(undefined, undefined, "Support enquiry")}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle />
            <span>Messages</span>
          </a>
        </Button>
      </nav>
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>xplore by Gharpayy</SheetTitle>
          </SheetHeader>
          <div className="grid gap-3 p-6">
            <Button asChild onClick={() => setMenu(false)}>
              <Link to="/">Discover stays</Link>
            </Button>
            <Button asChild variant="outline" onClick={() => setMenu(false)}>
              <Link to="/explore/search" search={searchDefaults}>
                Search stays
              </Link>
            </Button>
            <Button asChild variant="outline" onClick={() => setMenu(false)}>
              <Link to="/journeys/$slug" params={{ slug: "relocating-employee" }}>
                Relocation journey
              </Link>
            </Button>
            <Button asChild variant="outline" onClick={() => setMenu(false)}>
              <Link to="/relocate">Your first 14 days</Link>
            </Button>
            <Button asChild variant="outline" onClick={() => setMenu(false)}>
              <Link to="/companies">For companies</Link>
            </Button>
            <Button asChild variant="outline" onClick={() => setMenu(false)}>
              <Link to="/explore/for-owners">List your space</Link>
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      <SupportDialog open={support} onOpenChange={setSupport} />
    </>
  );
}

export function SupportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Talk to Gharpayy</DialogTitle>
          <DialogDescription>
            Confirm your dates, room requirements, quote and written terms directly with Gharpayy.
          </DialogDescription>
        </DialogHeader>
        <p className="notice">
          Opening a contact link does not send a request. Review and send your message yourself in
          WhatsApp.
        </p>
        <Button asChild>
          <a href={contactLink(undefined)} target="_blank" rel="noopener noreferrer">
            Continue on WhatsApp <ArrowRight />
          </a>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
