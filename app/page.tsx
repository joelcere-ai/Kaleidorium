"use client";
import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import ArtDiscovery from "@/components/art-discovery";
import { ProfilePage } from '@/components/profile-page';
import { AboutContent } from "@/components/about-content";
import { PricingContent } from "@/components/pricing-content";
import { NewMobileHeader } from "@/components/new-mobile-header";
import { DesktopHeader } from "@/components/desktop-header";
import MobileCardStack from "@/components/mobile-card-stack";
import { ImageOverlay } from "@/components/image-overlay";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Heart, ArrowLeft, X, ThumbsUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useMobileDetection } from "@/hooks/use-mobile-detection";
import { useState as useStateContact } from "react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { WhyKaleidoriumPage } from "@/components/why-kaleidorium";
import { loadTempCollection, saveTempCollection } from "@/lib/temp-collection";
import { migrateTempPreferencesToDb } from "@/lib/temp-preferences";
import { mapDbArtworkToArtwork } from "@/lib/taste-profile";
import { stashPendingDiscoverArtwork } from "@/lib/discover-deep-link";
import type { Artwork } from "@/types/artwork";
import { ArtworkSearchProvider, useArtworkSearch } from "@/contexts/artwork-search-context";
import { CollectionPageContent } from "@/components/collection-page-content";
import { GlobalArtworkSearchBar, GlobalArtworkSearchResults } from "@/components/global-artwork-search"
import { ViewStructuredData } from "@/components/view-structured-data";

// Defined outside HomeContent so the mobile keyboard resize does not remount the form and clear it
function ContactForm() {
  const [email, setEmail] = useStateContact("");
  const [subject, setSubject] = useStateContact("");
  const [message, setMessage] = useStateContact("");
  const [status, setStatus] = useStateContact<string | null>(null);
  const [loading, setLoading] = useStateContact(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    
    try {
      console.log('Sending email via client-side EmailJS...');
      
      // Send email directly via EmailJS from client-side
      const response = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: 'service_za8v4ih',
          template_id: 'template_qo87gc7',
          user_id: 'CRMHpV3s39teTwijy',
          template_params: {
            to_email: 'kurator@kaleidorium.com',
            from_email: email,
            subject: subject,
            message: message,
          },
        }),
      });
      
      console.log('EmailJS response status:', response.status);
      
      if (response.ok) {
        console.log('Email sent successfully');
        setStatus("Your message is on its way. Our curators will reply shortly.");
        setEmail("");
        setSubject("");
        setMessage("");
      } else {
        const errorText = await response.text();
        console.error('EmailJS error:', errorText);
        setStatus("Sorry, your message could not be sent. Please email us directly at kurator@kaleidorium.com.");
      }
    } catch (error) {
      console.error('Contact form error:', error);
      setStatus("Sorry, your message could not be sent. Please email us directly at kurator@kaleidorium.com.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label className="block mb-1.5 text-sm font-medium text-[#1E1E1C]">Your Email</label>
        <input
          type="email"
          className="w-full rounded-lg border border-[rgba(30,30,28,0.14)] bg-white px-3 py-2 text-sm text-[#1E1E1C] placeholder:text-[#8A8A84] focus:outline-none focus:border-[#6B4FD4] focus:ring-2 focus:ring-[#6B4FD4]/15"
          value={email}
          onChange={e => setEmail(e.target.value)}
          required
          placeholder="your@email.com"
        />
      </div>
      <div>
        <label className="block mb-1.5 text-sm font-medium text-[#1E1E1C]">Subject</label>
        <input
          className="w-full rounded-lg border border-[rgba(30,30,28,0.14)] bg-white px-3 py-2 text-sm text-[#1E1E1C] placeholder:text-[#8A8A84] focus:outline-none focus:border-[#6B4FD4] focus:ring-2 focus:ring-[#6B4FD4]/15"
          value={subject}
          onChange={e => setSubject(e.target.value)}
          required
          placeholder="Subject"
        />
      </div>
      <div>
        <label className="block mb-1.5 text-sm font-medium text-[#1E1E1C]">Message</label>
        <textarea
          className="w-full rounded-lg border border-[rgba(30,30,28,0.14)] bg-white px-3 py-2 text-sm text-[#1E1E1C] placeholder:text-[#8A8A84] focus:outline-none focus:border-[#6B4FD4] focus:ring-2 focus:ring-[#6B4FD4]/15"
          value={message}
          onChange={e => setMessage(e.target.value)}
          required
          placeholder="Type your message here..."
          rows={6}
        />
      </div>
      <Button type="submit" size="sm" disabled={loading}>
        {loading ? "Sending..." : "Send message"}
      </Button>
      {status && <p className="text-sm text-[#6B4FD4]">{status}</p>}
    </form>
  );
}

function HomeContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { isMobile } = useMobileDetection();
  const { toast } = useToast();
  
  // Determine current view from search params
  const getCurrentView = (): "discover" | "collection" | "profile" | "why-kaleidorium" | "for-artists" | "for-galleries" | "about" | "contact" | "pricing" | "terms" | "privacy" => {
    const viewParam = searchParams.get("view");
    if (viewParam && ["collection", "profile", "why-kaleidorium", "for-artists", "for-galleries", "about", "contact", "pricing", "terms", "privacy"].includes(viewParam)) {
      return viewParam as any;
    }
    return "discover";
  };

  // Get artwork ID from search params
  const getArtworkId = (): string | null => {
    return searchParams.get("artworkId");
  };

  
  const [view, setViewState] = useState<"discover" | "collection" | "profile" | "why-kaleidorium" | "for-artists" | "for-galleries" | "about" | "contact" | "pricing" | "terms" | "privacy">(getCurrentView());
  const [collectionCount, setCollectionCount] = useState(0);
  const [collection, setCollection] = useState<any[]>([]);
  const [overlayImage, setOverlayImage] = useState<{ url: string; alt: string } | null>(null);
  const [dbCollection, setDbCollection] = useState<any[]>([]);
  const [user, setUser] = useState<any>(null);
  
  // Update view when pathname changes
  useEffect(() => {
    const currentView = getCurrentView();
    // If artworkId is present, ensure we're on discover view
    const artworkId = getArtworkId();
    if (artworkId && currentView !== "discover") {
      setViewState("discover");
    } else if (currentView !== view) {
      setViewState(currentView);
    }
  }, [pathname, searchParams]);

  // The For Artists / For Galleries pages now live on "Why Join?" with the role preselected.
  useEffect(() => {
    if (view === "for-artists" || view === "for-galleries") {
      router.replace(`/?view=why-kaleidorium&role=${view === "for-artists" ? "artist" : "gallery"}`);
    }
  }, [view]);


  // Create a setView function that updates both state and URL
  const setView = (newView: "discover" | "collection" | "featured" | "taste-profile" | "profile" | "why-kaleidorium" | "for-artists" | "for-galleries" | "about" | "contact" | "pricing" | "terms" | "privacy") => {
    if (newView === "featured") {
      router.push("/featured");
      return;
    }
    if (newView === "taste-profile") {
      router.push("/taste-profile");
      return;
    }
    setViewState(newView);
    if (newView === "discover") {
      router.push("/", { scroll: false });
    } else {
      router.push(`/?view=${newView}`, { scroll: false });
    }
  };

  const loadCollectionFromStorage = useCallback(() => {
    const parsed = loadTempCollection();
    setCollection(parsed);
    if (!user) {
      setCollectionCount(parsed.length);
    }
    return parsed;
  }, [user]);

  // Load anonymous collection from localStorage on mount
  useEffect(() => {
    loadCollectionFromStorage();
  }, [loadCollectionFromStorage]);

  const migrateTempCollectionToDb = useCallback(async (userId: string) => {
    const tempItems = loadTempCollection();
    if (tempItems.length === 0) return false;

    for (const artwork of tempItems) {
      if (!artwork?.id) continue;
      const { data: existing } = await supabase
        .from('Collection')
        .select('id')
        .eq('user_id', userId)
        .eq('artwork_id', Number(artwork.id))
        .maybeSingle();

      if (!existing) {
        const { error: insertError } = await supabase
          .from('Collection')
          .insert({ user_id: userId, artwork_id: Number(artwork.id) });
        if (insertError) {
          console.error('Error migrating artwork to collection:', insertError);
        }
      }
    }

    localStorage.removeItem('kaleidorium_temp_collection');
    return true;
  }, []);

  // ── Fetch registered user's DB collection ────────────────────────────────
  const fetchUserCollection = useCallback(async () => {
    if (!user) return;
    try {
      const { data: collectionRows, error: collectionError } = await supabase
        .from('Collection')
        .select('artwork_id')
        .eq('user_id', user.id);

      if (collectionError) {
        console.error('Error fetching user collection:', collectionError);
        return;
      }

      let artworkIds = collectionRows?.map((row: { artwork_id: number }) => row.artwork_id) || [];

      if (artworkIds.length === 0) {
        const migrated = await migrateTempCollectionToDb(user.id);
        if (migrated) {
          const { data: rowsAfterMigration } = await supabase
            .from('Collection')
            .select('artwork_id')
            .eq('user_id', user.id);
          artworkIds = rowsAfterMigration?.map((row: { artwork_id: number }) => row.artwork_id) || [];
        }
      }

      if (artworkIds.length === 0) {
        const tempFallback = loadTempCollection();
        if (tempFallback.length > 0) {
          setCollection(tempFallback);
          setCollectionCount(tempFallback.length);
          return;
        }
        setDbCollection([]);
        setCollectionCount(0);
        return;
      }

      const { data: artworks, error: artworkError } = await supabase
        .from('Artwork')
        .select('*')
        .in('id', artworkIds);

      if (!artworkError && artworks) {
        setDbCollection(artworks);
        setCollectionCount(artworks.length);
      }
    } catch (error) {
      console.error('Error in fetchUserCollection:', error);
    }
  }, [user, migrateTempCollectionToDb]);

  const syncCollection = useCallback(() => {
    if (user) {
      fetchUserCollection();
    } else {
      loadCollectionFromStorage();
    }
  }, [user, fetchUserCollection, loadCollectionFromStorage]);

  // Refresh collection whenever the user opens the Collection view
  useEffect(() => {
    if (view !== 'collection') return;
    syncCollection();
  }, [view, syncCollection]);

  // Fetch on login / user change
  useEffect(() => {
    if (user?.id) {
      migrateTempPreferencesToDb(user.id);
    }
    fetchUserCollection();
  }, [fetchUserCollection, user?.id]);

  const resolveActiveCollection = useCallback((): Artwork[] => {
    if (!user) return collection;
    if (dbCollection.length > 0) {
      return dbCollection.map((row) =>
        mapDbArtworkToArtwork(row as Record<string, unknown>)
      );
    }
    return collection;
  }, [user, dbCollection, collection]);

  const displayCollectionCount = resolveActiveCollection().length;

  // Initialize user authentication
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user || null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });
    return () => subscription.unsubscribe();
  }, []);


  // Enhanced localStorage helpers for temporary collection
  const saveTemporaryCollection = (newCollection: Artwork[]) => {
    try {
      saveTempCollection(newCollection);
      setCollection(newCollection);
      setCollectionCount(newCollection.length);
    } catch (error) {
      console.error('Failed to save temporary collection:', error);
    }
  };

  // Collection management functions
  const handleRemoveFromCollection = async (id: string) => {
    if (!user) {
      // Handle temporary collection removal
      const newCollection = collection.filter((item) => item.id !== id);
      setCollection(newCollection);
      saveTemporaryCollection(newCollection); // Persist to localStorage
      
      const removedArtwork = collection.find((item) => item.id === id);
      toast({
        title: "Removed from collection",
        description: removedArtwork ? `\"${removedArtwork.title}\" has been removed from your collection.` : "Artwork removed from collection.",
      });
      return;
    }

    try {
      // Remove from Supabase database
      const { error } = await supabase
        .from('Collection')
        .delete()
        .eq('user_id', user.id)
        .eq('artwork_id', Number(id));

      if (error) {
        console.error('Error removing from collection:', error);
        toast({
          title: "Error",
          description: "Failed to remove artwork from collection. Please try again.",
          variant: "destructive",
        });
        return;
      }

      // Update local state
      setDbCollection(prev => prev.filter((item) => item.id !== id));
      setCollection(prev => prev.filter((item) => item.id !== id));
      
      // Update collection count
      setCollectionCount(Math.max(0, collectionCount - 1));
      
      toast({
        title: "Removed from collection",
        description: "Artwork has been removed from your collection.",
      });
    } catch (error) {
      console.error('Error removing from collection:', error);
      toast({
        title: "Error",
        description: "Failed to remove artwork from collection. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Open full-size artwork overlay (same as Discover)
  const openCollectionImageOverlay = (artwork: { artwork_image?: string; title?: string }) => {
    if (!artwork.artwork_image) return;
    setOverlayImage({ url: artwork.artwork_image, alt: artwork.title || "Artwork" });
  };

  const closeCollectionImageOverlay = () => {
    setOverlayImage(null);
  };

  // Terms of Service content component
  const TermsContent = () => {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>1. Acceptance of Terms</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            By accessing and using Kaleidorium ("the Service"), you accept and agree to be bound by the terms and provision of this agreement.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>2. Use License</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            Permission is granted to temporarily use Kaleidorium for personal, non-commercial transitory viewing only. This is the grant of a license, not a transfer of title.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>3. Disclaimer</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            The materials on Kaleidorium are provided on an 'as is' basis. Kaleidorium makes no warranties, expressed or implied, and hereby disclaims and negates all other warranties including without limitation, implied warranties or conditions of merchantability, fitness for a particular purpose, or non-infringement of intellectual property or other violation of rights.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>4. Limitations</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            In no event shall Kaleidorium or its suppliers be liable for any damages (including, without limitation, damages for loss of data or profit, or due to business interruption) arising out of the use or inability to use the materials on Kaleidorium, even if Kaleidorium or a Kaleidorium authorized representative has been notified orally or in writing of the possibility of such damage.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>5. Accuracy of materials</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            The materials appearing on Kaleidorium could include technical, typographical, or photographic errors. Kaleidorium does not warrant that any of the materials on its website are accurate, complete or current.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>6. Links</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            Kaleidorium has not reviewed all of the sites linked to our website and is not responsible for the contents of any such linked site. The inclusion of any link does not imply endorsement by Kaleidorium of the site.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>7. Modifications</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            Kaleidorium may revise these terms of service for its website at any time without notice. By using this website you are agreeing to be bound by the then current version of these terms of service.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>8. Governing Law</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            These terms and conditions are governed by and construed in accordance with the laws of the United States and you irrevocably submit to the exclusive jurisdiction of the courts in that state or location.
          </p>
        </div>
      </div>
    );
  };

  // Privacy & Data Policy content component
  const PrivacyContent = () => {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>1. Information We Collect</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            We collect information you provide directly to us, such as when you create an account, use our services, or contact us for support. This may include your name, email address, and any other information you choose to provide.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>2. How We Use Your Information</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            We use the information we collect to provide, maintain, and improve our services, process transactions, send you technical notices and support messages, and communicate with you about products, services, and events.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>3. Information Sharing</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            We do not sell, trade, or otherwise transfer your personal information to third parties without your consent, except as described in this policy. We may share your information with service providers who assist us in operating our website and conducting our business.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>4. Data Security</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            We implement appropriate security measures to protect your personal information against unauthorized access, alteration, disclosure, or destruction. However, no method of transmission over the internet is 100% secure.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>5. Cookies and Tracking</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            We use cookies and similar tracking technologies to collect and use personal information about you. You can control cookies through your browser settings.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>6. Your Rights</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            You have the right to access, update, or delete the information we have on you. You also have the right to opt out of certain communications from us.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>7. Children's Privacy</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            Our service is not intended for children under 13 years of age. We do not knowingly collect personal information from children under 13.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>8. Changes to This Policy</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            We may update this privacy policy from time to time. We will notify you of any changes by posting the new policy on this page and updating the "last updated" date.
          </p>
        </div>

        <div>
          <h2 className="text-sm font-sans font-bold text-black mb-3" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>9. Contact Us</h2>
          <p className="text-sm font-sans text-black mb-4" style={{fontSize: '14px', fontFamily: 'Arial, sans-serif'}}>
            If you have any questions about this privacy policy, please contact us at kurator@kaleidorium.com.
          </p>
        </div>
      </div>
    );
  };

  console.log('Page.tsx: Showing unified app with view =', view);

  // Render appropriate header based on view
  const renderHeader = () => {
    if (isMobile) {
      return <NewMobileHeader currentPage={view} collectionCount={displayCollectionCount} setView={setView} />;
    } else {
      return (
        <DesktopHeader 
          currentPage={view} 
          collectionCount={displayCollectionCount} 
          setView={setView}
          onToggleFilters={() => {
            // Call the global toggle function from ArtDiscovery component
            if ((window as any).toggleDesktopFilters) {
              (window as any).toggleDesktopFilters();
            } else {
              console.log('Desktop filters not yet available');
            }
          }}
          isFiltering={false}
          showFilters={false}
        />
      );
    }
  };

  // Render appropriate content based on view
  const renderContent = () => {
    switch (view) {
      case "discover":
        return (
          <ArtDiscovery
            view="discover"
            setView={setView}
            collectionCount={collectionCount}
            setCollectionCount={setCollectionCount}
            onCollectionSync={syncCollection}
            selectedArtworkId={getArtworkId()}
            onToggleDesktopFilters={() => {}}
          />
        );
      
      case "collection": {
        const activeCollection = resolveActiveCollection();
        const handleViewInDiscover = (artwork: Artwork) => {
          const artworkId = String(artwork.id).split("_")[0];
          stashPendingDiscoverArtwork(artwork);
          setViewState("discover");
          router.push(`/?artworkId=${encodeURIComponent(artworkId)}`, { scroll: false });
        };

        return (
          <div className="flex-1 overflow-y-auto">
            <CollectionPageContent
              artworks={activeCollection}
              isMobile={isMobile}
              onRemoveFromCollection={handleRemoveFromCollection}
              onViewInDiscover={handleViewInDiscover}
              onDiscover={() => setView("discover")}
            />
          </div>
        );
      }
      
      case "profile":
        return (
          <div className="flex-1 overflow-y-auto">
            <ProfilePage collection={user ? dbCollection : collection} onReturnToDiscover={() => setView("discover")} />
          </div>
        );
      
      case "why-kaleidorium": {
        const roleParam = searchParams.get("role") as "collector" | "artist" | "gallery" | null;
        const validRole = roleParam && ["collector", "artist", "gallery"].includes(roleParam) ? roleParam : null;
        return (
          <div className="flex-1 min-h-0 overflow-y-auto">
            <WhyKaleidoriumPage initialRole={validRole} />
          </div>
        );
      }

      case "for-artists":
      case "for-galleries":
        return null;
      
      case "about":
        return (
          <div className="flex-1 overflow-y-auto">
            {isMobile ? (
              <div>
                <AboutContent setView={setView} />
              </div>
            ) : (
              <AboutContent setView={setView} />
            )}
          </div>
        );
      
      case "contact":
        return (
          <div className="flex-1 overflow-y-auto bg-[#F3F3F1]">
            <div className="taste-profile-page">
              <div className="taste-profile-inner">
                <div className="mx-auto w-full max-w-2xl">
                  <header className="taste-profile-header">
                    <div>
                      <h1 className="taste-profile-title">Contact us</h1>
                      <p className="taste-profile-subtitle">
                        Questions, feedback or partnership ideas? Send us a message and our curators will get back to you.
                      </p>
                    </div>
                  </header>
                  <section className="taste-profile-panel">
                    <ContactForm />
                  </section>
                </div>
              </div>
            </div>
          </div>
        );
      
      case "pricing":
        return (
          <div className="flex-1 overflow-y-auto">
            <PricingContent />
          </div>
        );
      
      case "terms":
        return (
          <div className="flex-1 overflow-y-auto">
            <div className="container mx-auto px-4 py-8 max-w-3xl">
              <div className="flex items-center justify-between mb-8">
                <h1 className="text-base font-serif font-bold text-black" style={{fontSize: '16px', fontFamily: 'Times New Roman, serif'}}>Terms of Service</h1>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setView("discover")}
                  className="text-gray-600 hover:text-gray-900 h-10 w-10"
                >
                  <X className="w-6 h-6" />
                </Button>
              </div>
              <TermsContent />
            </div>
          </div>
        );
      
      case "privacy":
        return (
          <div className="flex-1 overflow-y-auto">
            <div className="container mx-auto px-4 py-8 max-w-3xl">
              <div className="flex items-center justify-between mb-8">
                <h1 className="text-base font-serif font-bold text-black" style={{fontSize: '16px', fontFamily: 'Times New Roman, serif'}}>Privacy & Data Policy</h1>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setView("discover")}
                  className="text-gray-600 hover:text-gray-900 h-10 w-10"
                >
                  <X className="w-6 h-6" />
                </Button>
              </div>
              <PrivacyContent />
            </div>
          </div>
        );
      
      default:
        return (
          <ArtDiscovery
            view="discover"
            setView={setView}
            collectionCount={collectionCount}
            setCollectionCount={setCollectionCount}
            onCollectionSync={syncCollection}
            selectedArtworkId={getArtworkId()}
          />
        );
    }
  };

  const mobileContentPadding = isMobile
    ? {
        paddingTop: 'calc(96px + env(safe-area-inset-top))',
        paddingBottom: 'calc(24px + env(safe-area-inset-bottom))',
      }
    : {};

  const { hasActiveSearch } = useArtworkSearch();
  const showGlobalSearchResults = hasActiveSearch && view !== "discover";

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <ViewStructuredData view={view} role={searchParams.get("role")} />
      {renderHeader()}
      {!isMobile && <GlobalArtworkSearchBar hideBar={view === "discover" || view === "collection"} />}
      <main
        className="flex-1 flex flex-col"
        style={mobileContentPadding}
      >
        {showGlobalSearchResults ? <GlobalArtworkSearchResults /> : renderContent()}
      </main>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <ArtworkSearchProvider>
        <HomeContent />
      </ArtworkSearchProvider>
    </Suspense>
  );
}

