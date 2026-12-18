// Community gym playlists ranked by lifter votes, with local saves and inline players.
import { journey } from "@/lib/analytics/journey";
import { useState, useEffect, useRef } from "react";
import Head from "next/head";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { devLog } from "@/lib/processing-utils";
import { useLocalStorage } from "usehooks-ts";
import { useSession } from "next-auth/react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  PLAYLIST_CATEGORIES,
  getPlaylistPlatform,
} from "@/components/playlist-leaderboard/playlist-utils";
import { fetchPlaylists } from "@/lib/playlists/playlist-store";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PlaylistCard } from "@/components/playlist-leaderboard/playlist-card";
import { PlaylistPodium } from "@/components/playlist-leaderboard/playlist-podium";
import { PlaylistCreateEditDialog } from "@/components/playlist-leaderboard/playlist-create-edit";
import { PlaylistReportDialog } from "@/components/playlist-leaderboard/playlist-report";
import { PlaylistArtReviewDialog } from "@/components/playlist-leaderboard/playlist-art-review";
import { PlaylistAdminBanner } from "@/components/playlist-leaderboard/playlist-admin";
import {
  VoteWeightBanner,
  useVoteWeight,
} from "@/components/playlist-leaderboard/playlist-vote-weight";
import { buildLeaderboardJsonLd } from "@/components/playlist-leaderboard/playlist-jsonld";
import {
  TrendingUp,
  Clock,
  Heart,
  AudioLines,
  Search,
  SlidersHorizontal,
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  PageContainer,
  PageHeaderHeading,
  PageHeaderDescription,
} from "@/components/page-header";
import { getRelatedArticles } from "@/lib/articles";
import { RelatedArticles } from "@/components/articles/article-cards";

const ITEMS_PER_PAGE = 10;

// ---------------------------------------------------------------------------------------------------
// ISR - Incremental Static Regeneration on Next.js
// Doesn't run on dev but on Vercel it will access the kv store directly to pre-cache page at build
// ---------------------------------------------------------------------------------------------------
export async function getStaticProps() {
  const relatedArticles = getRelatedArticles("Gym Music");

  if (process.env.NEXT_PUBLIC_USE_DEMO_PLAYLISTS === "true") {
    console.log(
      "NEXT_PUBLIC_USE_DEMO_PLAYLISTS=true: using demo playlist data",
    );
    return {
      props: { initialPlaylists: dummyPlaylists, relatedArticles },
    };
  }

  // If KV quota is full, just let this fail so that the Vercel deploy won't build
  // Then it keeps the last previous working build running for the public
  try {
    // Use console.log here not devLog - so we can see this in the Vercel build logs
    console.log(`getStaticProps: reading kvstore data`);
    const initialPlaylists = await fetchPlaylists();
    console.log(
      `getStaticProps: caching initialPlaylists (length: ${initialPlaylists.length}) `,
    );
    return {
      props: { initialPlaylists, relatedArticles },
      revalidate: 600, // Revalidate for everyone every 10 minutes
    };
  } catch (error) {
    console.error("Error fetching playlists:", error);
    return {
      props: { initialPlaylists: [], relatedArticles },
    };
  }
}

/**
 * Gym Music Playlist Leaderboard page. Renders a community-driven, voteable playlist directory with
 * tabs for top/new/saved playlists, category filters, and add/edit playlist dialogs.
 * @param {Object} props
 * @param {Array} props.initialPlaylists - Pre-fetched playlist array from the Vercel KV store, used for ISR hydration.
 */
export default function GymPlaylistLeaderboard({
  initialPlaylists,
  relatedArticles,
}) {
  const { data: session, status: authStatus } = useSession();
  const [playlists, setPlaylists] = useState(initialPlaylists);
  const [page, setCurrentPage] = useState(1);

  const [currentPlaylist, setCurrentPlaylist] = useState({
    id: "",
    title: "",
    description: "",
    url: "",
    categories: [],
    upVotes: 0,
    downVotes: 0,
  });
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [clientVotes, setClientVotes] = useLocalStorage(
    LOCAL_STORAGE_KEYS.PLAYLIST_VOTES,
    {},
    { initializeWithValue: false },
  ); // Track user votes in client local storage
  const [savedPlaylists, setSavedPlaylists] = useLocalStorage(
    LOCAL_STORAGE_KEYS.SAVED_PLAYLISTS,
    [],
    { initializeWithValue: false },
  );
  // Vote weight is verified server-side from the linked sheet, so the requests carry its id.
  const [sheetInfo] = useLocalStorage(LOCAL_STORAGE_KEYS.SHEET_INFO, null, {
    initializeWithValue: false,
  });
  const [reportedPlaylists, setReportedPlaylists] = useLocalStorage(
    LOCAL_STORAGE_KEYS.REPORTED_PLAYLISTS,
    [],
    { initializeWithValue: false },
  );
  const [currentTab, setCurrentTab] = useState("top");
  const [playingId, setPlayingId] = useState(null); // Only one inline player open at a time
  const [reportTarget, setReportTarget] = useState(null);
  const [artReviewTarget, setArtReviewTarget] = useState(null);
  const [selectedCategories, setSelectedCategories] = useState([]);

  // Rankings sort on scores frozen at the last view change, so a vote updates the number
  // on the card without throwing the playlist up, down or onto another page under the
  // lifter's thumb. Changing tab, search or filters re-ranks with the live scores.
  const [rankScores, setRankScores] = useState(() =>
    snapshotScores(initialPlaylists),
  );
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const resultsRef = useRef(null);
  const { toast } = useToast();
  const prefersReducedMotion = useReducedMotion();
  const isAdmin = Boolean(session?.user?.isLeaderboardAdmin);
  const voteWeight = useVoteWeight(authStatus, sheetInfo?.ssid);

  // On mount - delete all the localstorage votes older than 10 minutes so the user can vote again
  // FIXME: implement the 10 minute timeout on the server using IP throttling
  useEffect(() => {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEYS.PLAYLIST_VOTES);
    if (!raw) return;

    let stored;
    try {
      stored = JSON.parse(raw);
    } catch {
      return;
    }

    const currentTime = Date.now();
    const tenMinutesInMs = 10 * 60 * 1000;
    let hasChanges = false;

    Object.keys(stored).forEach((playlistId) => {
      const vote = stored[playlistId];
      if (!vote.timestamp || currentTime - vote.timestamp > tenMinutesInMs) {
        delete stored[playlistId];
        hasChanges = true;
      }
    });

    if (hasChanges) {
      setClientVotes(stored);
    }
  }, [setClientVotes]);

  const resetResults = () => {
    setPlayingId(null);
    setCurrentPage(1);
    setRankScores(snapshotScores(playlists));
  };

  const clearFilters = () => {
    resetResults();
    setSearch("");
    setSelectedCategories([]);
  };

  const categories = PLAYLIST_CATEGORIES;

  const openAddDialog = () => {
    journey("playlist_add");
    setIsEditMode(false);
    setCurrentPlaylist({
      id: "",
      title: "",
      description: "",
      url: "",
      categories: [],
      upVotes: 0,
      downVotes: 0,
    });
    setIsDialogOpen(true);
  };

  const openEditDialog = (playlist) => {
    setIsEditMode(true);
    setCurrentPlaylist(playlist);
    setIsDialogOpen(true);
  };

  // --------------------------------------------------------------------------
  // handleVote - process votes in localstorage (optimistic UI) and API point
  // The api is made to allow withdrawing of votes. e.g.: decrement an upvote
  // But it's too annoying to let people undo votes.
  // --------------------------------------------------------------------------
  const handleVote = async (id, isUpvote) => {
    const updatedClientVotes = { ...clientVotes };
    const currentPlaylist = playlists.find((playlist) => playlist.id === id);

    if (!currentPlaylist) return;

    const voteType = isUpvote ? "upVote" : "downVote";
    const currentVote = updatedClientVotes[id]?.vote;

    // Update vote state with playlist id, vote, and the timestamp
    updatedClientVotes[id] = {
      vote: voteType,
      timestamp: Date.now(),
    };

    const action = "increment"; // In the API you can send decrements, but we are not doing this anymore

    // Set the new state optimistally before the API call
    if (!isAdmin) setClientVotes(updatedClientVotes);
    if (isAdmin) setClientVotes({}); // Just clear votes so UI doesn't get set

    try {
      const result = await sendVote(id, voteType, action, sheetInfo?.ssid);
      if (result?.throttled) {
        toast({ description: "You already voted for this recently." });
        return;
      }
      devLog(result);

      // Update playlists based on the new vote state
      const applyVote = (playlist) => {
        if (playlist.id === id) {
          if (result.upVotes)
            return {
              ...playlist,
              upVotes: result.upVotes,
            };

          if (result.downVotes)
            return {
              ...playlist,
              downVotes: result.downVotes,
            };

          // Should not happen - but just in case
          return calculateVoteChange(playlist, isUpvote, currentVote);
        }
        return playlist;
      };

      setPlaylists((prev) => prev.map(applyVote));
    } catch (error) {
      console.error("Error sending vote:", error);
      // Handle error (e.g., revert state, show an error message)
    }
  };

  // --------------------------------------------------------------------------
  // Form handler for Add/Edit playlist dialog
  // --------------------------------------------------------------------------
  const handlePlaylistAction = async (playlistData) => {
    devLog(`handlePlaylistAction dialog activity:`);
    devLog(playlistData);

    try {
      let response;
      if (isEditMode) {
        response = await fetch(`/api/playlists?id=${currentPlaylist.id}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(playlistData),
        });
      } else {
        response = await fetch("/api/playlists", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(playlistData),
        });
      }

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "An unknown error occurred");
      }

      const responseData = await response.json();
      const persistedPlaylist = responseData.playlist;

      setPlaylists((prevPlaylists) => {
        if (isEditMode) {
          return prevPlaylists.map((playlist) =>
            playlist.id === currentPlaylist.id
              ? { ...playlist, ...persistedPlaylist }
              : playlist,
          );
        } else {
          return [...prevPlaylists, persistedPlaylist];
        }
      });

      toast({
        title: isEditMode ? "Playlist Updated" : "Playlist Added",
        description: isEditMode
          ? "✅ Your changes are now live."
          : "🎵 Thanks for the submission! Go vote for your favorites.",
      });
    } catch (error) {
      console.error(
        isEditMode ? "Error updating playlist:" : "Error adding playlist",
        error,
      );
      toast({
        title: isEditMode ? "Update Failed" : "Could Not Add Playlist",
        description:
          error.message ||
          "Something went wrong while saving your playlist. Please try again.",
        variant: "destructive",
      });
    }
    setIsDialogOpen(false);
  };

  const refreshPlaylistMetadata = (updatedPlaylist) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === updatedPlaylist.id ? { ...p, ...updatedPlaylist } : p,
      ),
    );
  };

  const deletePlaylist = async (id) => {
    try {
      const response = await fetch(`/api/playlists?id=${id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to delete playlist");
      }
      // Update the local state by removing the deleted playlist
      setPlaylists((prevPlaylists) =>
        prevPlaylists.filter((playlist) => playlist.id !== id),
      );

      // Show a success message
      // FIXME: Undo button would be nice
      toast({
        title: "Success",
        description: "Playlist deleted successfully!",
      });
    } catch (error) {
      console.error("Error deleting playlist:", error);
      // Show an error message
      toast({
        title: "Error",
        description: "Failed to delete playlist. Please try again.",
        variant: "destructive",
      });
    }
  };

  const toggleCategory = (category) => {
    resetResults();
    setSelectedCategories((prev) =>
      prev.includes(category)
        ? prev.filter((c) => c !== category)
        : [...prev, category],
    );
  };

  // Playlists added since the snapshot fall back to their live score.
  const rankedScore = (playlist) =>
    rankScores[playlist.id] ?? scoreOf(playlist);
  const byRankedScore = (a, b) => rankedScore(b) - rankedScore(a);

  const sortFunctions = {
    top: byRankedScore,
    new: (a, b) => {
      if (a.timestamp && b.timestamp) {
        return b.timestamp - a.timestamp;
      }
      return 0;
    },
    saved: byRankedScore,
  };

  const toggleSavePlaylist = (playlistId) => {
    if (!savedPlaylists.includes(playlistId)) journey("playlist_save");
    setSavedPlaylists((prev) => {
      if (prev.includes(playlistId)) {
        return prev.filter((id) => id !== playlistId);
      } else {
        return [...prev, playlistId];
      }
    });
  };

  const query = search.trim().toLowerCase();
  const hasFilters = Boolean(query) || selectedCategories.length > 0;
  const filteredAndSortedPlaylists = playlists
    .filter((playlist) => {
      if (currentTab === "saved" && !savedPlaylists.includes(playlist.id))
        return false;
      if (
        selectedCategories.length &&
        !playlist.categories.some((cat) => selectedCategories.includes(cat))
      )
        return false;
      return (
        !query ||
        [
          playlist.title,
          playlist.description,
          getPlaylistPlatform(playlist.url).name,
          ...playlist.categories,
        ].some((value) => value?.toLowerCase().includes(query))
      );
    })
    .sort(sortFunctions[currentTab]);

  const resultCount = filteredAndSortedPlaylists.length;
  const totalPages = Math.ceil(resultCount / ITEMS_PER_PAGE);
  // Removing the last saved playlist on a page can shrink the list.
  const currentPage = Math.min(page, totalPages || 1);

  const paginatedPlaylists = filteredAndSortedPlaylists.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  );

  // Cards enter, leave and reshuffle whenever the tab, category filter or page
  // changes. Matches the lift card motion in src/pages/log.js.
  const cardTransition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: "easeOut" };
  const cardInitial = prefersReducedMotion
    ? { opacity: 1 }
    : { opacity: 0, y: 12, scale: 0.98 };
  const cardAnimate = prefersReducedMotion
    ? { opacity: 1 }
    : { opacity: 1, y: 0, scale: 1 };
  const cardExit = prefersReducedMotion
    ? { opacity: 0 }
    : { opacity: 0, scale: 0.97 };

  const handlePageChange = (newPage) => {
    setPlayingId(null);
    setCurrentPage(newPage);
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: "start" });
  };

  const togglePlay = (id) => {
    if (playingId !== id) journey("playlist_play");
    setPlayingId((prev) => (prev === id ? null : id));
  };

  const handleReported = (id) => {
    setReportedPlaylists((prev) => (prev.includes(id) ? prev : [...prev, id]));
    toast({
      title: "Report sent",
      description:
        "Thanks, that goes straight to the site owner. We'll take a look.",
    });
  };

  // An admin approving or hiding cover art changes what the public payload would contain,
  // so mirror the new shape into local state rather than waiting on revalidation.
  const applyArtDecision = (updatedPlaylist) => {
    setPlaylists((prev) =>
      prev.map((playlist) =>
        playlist.id === updatedPlaylist.id
          ? {
              ...playlist,
              thumbnailUrl: updatedPlaylist.thumbnailUrl,
              thumbnailStatus: updatedPlaylist.thumbnailStatus,
            }
          : playlist,
      ),
    );
  };

  const totalReports = playlists.reduce(
    (total, playlist) => total + (playlist.reportCount || 0),
    0,
  );
  const brokenLinkCount = playlists.filter(
    (playlist) => playlist.linkStatus === "broken",
  ).length;
  const withheldArtCount = playlists.filter(
    (playlist) =>
      playlist.thumbnailStatus === "pending" ||
      playlist.thumbnailStatus === "rejected",
  ).length;

  // The podium only earns its place where the ranking is real: the Top tab, first page.
  const showPodium =
    currentTab === "top" && currentPage === 1 && paginatedPlaylists.length >= 3;
  const podiumPlaylists = showPodium ? paginatedPlaylists.slice(0, 3) : [];
  const cardPlaylists = showPodium
    ? paginatedPlaylists.slice(3)
    : paginatedPlaylists;
  const firstCardRank =
    (currentPage - 1) * ITEMS_PER_PAGE + (showPodium ? 3 : 0) + 1;

  const canonicalURL =
    "https://www.strengthjourneys.xyz/gym-playlist-leaderboard";
  const title = "Top Gym Playlists: Barbell Lifting Music Leaderboard";
  const description =
    "Elevate your workouts with top-rated gym playlists. Discover the best music for weightlifting, powerlifting, and strength training.";
  const keywords =
    "gym playlists, workout music, lifting songs, powerlifting soundtrack, fitness motivation, strength training music";
  const ogTitle = "Gym Music Leaderboard: lifting playlists ranked by lifters";
  const ogDescription =
    "The playlists lifters actually train to, voted up by the community. Find your next heavy-day soundtrack or suggest your own.";
  const ogImageURL = "https://www.strengthjourneys.xyz/og/playlist.png";

  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="description" content={description} />

        <meta name="keywords" content={keywords} />
        <link rel="canonical" href={canonicalURL} />

        <meta name="robots" content="index, follow" />

        <meta property="og:title" content={ogTitle} />
        <meta property="og:description" content={ogDescription} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={canonicalURL} />
        <meta property="og:image" content={ogImageURL} />
        <meta
          property="og:image:alt"
          content="Top-voted gym playlists for lifting, ranked by lifter votes"
        />

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={ogTitle} />
        <meta name="twitter:description" content={ogDescription} />
        <meta name="twitter:image" content={ogImageURL} />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(
              buildLeaderboardJsonLd({
                playlists: filteredAndSortedPlaylists,
                canonicalURL,
                title,
                description,
              }),
            ),
          }}
        />
      </Head>
      <PageContainer>
        <header className="mb-5">
          <div className="flex items-center justify-between gap-2">
            <PageHeaderHeading
              icon={AudioLines}
              className="text-2xl md:text-3xl"
            >
              Gym Music Playlists
            </PageHeaderHeading>
            <Button
              onClick={openAddDialog}
              size="sm"
              aria-label="Suggest a playlist"
            >
              <Plus /> Suggest
              <span className="hidden sm:inline">a playlist</span>
            </Button>
          </div>
          <PageHeaderDescription className="text-muted-foreground mt-1 text-sm font-normal sm:text-base">
            Lifting playlists ranked by lifters. Vote for your favorites or save
            them for your next session.
          </PageHeaderDescription>
        </header>
        <section>
          {isAdmin && (
            <PlaylistAdminBanner
              playlistCount={playlists.length}
              reportCount={totalReports}
              withheldArtCount={withheldArtCount}
              brokenLinkCount={brokenLinkCount}
            />
          )}

          <PlaylistReportDialog
            playlist={reportTarget}
            onOpenChange={(open) => !open && setReportTarget(null)}
            onReported={handleReported}
          />

          <PlaylistArtReviewDialog
            playlist={artReviewTarget}
            onOpenChange={(open) => !open && setArtReviewTarget(null)}
            onUpdated={applyArtDecision}
          />

          <PlaylistCreateEditDialog
            isOpen={isDialogOpen}
            onOpenChange={setIsDialogOpen}
            isEditMode={isEditMode}
            currentPlaylist={currentPlaylist}
            onSubmit={handlePlaylistAction}
            categories={categories}
          />

          <Tabs
            value={currentTab}
            onValueChange={(value) => {
              resetResults();
              setCurrentTab(value);
            }}
            className="w-full"
          >
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <TabsList
                aria-label="Playlist views"
                className="grid w-full grid-cols-3 md:w-auto md:flex-1"
              >
                <TabsTrigger
                  value="top"
                  className="flex items-center justify-center gap-1 px-1 sm:gap-2"
                >
                  <TrendingUp className="h-4 w-4" />
                  <span>Top</span>
                </TabsTrigger>
                <TabsTrigger
                  value="new"
                  className="flex items-center justify-center gap-1 px-1 sm:gap-2"
                >
                  <Clock className="h-4 w-4" />
                  <span>New</span>
                </TabsTrigger>
                <TabsTrigger
                  value="saved"
                  className="flex items-center justify-center gap-1 px-1 sm:gap-2"
                >
                  <Heart className="h-4 w-4" />
                  <span>Saved</span>
                </TabsTrigger>
              </TabsList>
              <div className="flex gap-2 md:w-1/2">
                <div className="relative min-w-0 flex-1">
                  <Search className="text-muted-foreground absolute top-3 left-3 size-4" />
                  <Input
                    type="search"
                    className="pl-9"
                    placeholder="Search playlists"
                    aria-label="Search playlists"
                    value={search}
                    onChange={(event) => {
                      resetResults();
                      setSearch(event.target.value);
                    }}
                  />
                </div>
                <Button
                  variant="outline"
                  aria-controls="playlist-filters"
                  aria-expanded={filtersOpen}
                  onClick={() => setFiltersOpen(!filtersOpen)}
                  className="px-3"
                >
                  <SlidersHorizontal /> Filters
                  {selectedCategories.length > 0 &&
                    ` (${selectedCategories.length})`}
                </Button>
              </div>
            </div>
            <div
              id="playlist-filters"
              hidden={!filtersOpen}
              className="bg-card mt-3 rounded-xl border p-3"
            >
              <p className="mb-2 text-sm font-medium">
                Match any genre or mood
              </p>
              <div className="flex flex-wrap gap-2">
                {categories.map((category) => {
                  const active = selectedCategories.includes(category);
                  return (
                    <Button
                      key={category}
                      size="sm"
                      className="rounded-full"
                      aria-pressed={active}
                      variant={active ? "default" : "secondary"}
                      onClick={() => toggleCategory(category)}
                    >
                      {category}
                    </Button>
                  );
                })}
              </div>
            </div>
            <div className="my-4 flex flex-wrap items-center gap-2 text-sm">
              <span role="status" className="text-muted-foreground mr-auto">
                {resultCount} {resultCount === 1 ? "playlist" : "playlists"}
              </span>
              {!filtersOpen &&
                selectedCategories.map((category) => (
                  <Button
                    key={category}
                    size="sm"
                    variant="secondary"
                    className="rounded-full"
                    aria-label={`Remove ${category} filter`}
                    onClick={() => toggleCategory(category)}
                  >
                    {category}
                    <X />
                  </Button>
                ))}
              {hasFilters && (
                <Button size="sm" variant="ghost" onClick={clearFilters}>
                  Clear all
                </Button>
              )}
            </div>
            <TabsContent
              ref={resultsRef}
              value={currentTab}
              className="flex scroll-mt-24 flex-col gap-4"
            >
              {resultCount === 0 ? (
                <div className="text-muted-foreground flex flex-col items-center gap-3 py-12 text-center">
                  {hasFilters ? (
                    <>
                      <Search className="size-8" />
                      <p>
                        No {currentTab === "saved" ? "saved " : ""}playlists
                        match your filters.
                      </p>
                      <Button variant="outline" onClick={clearFilters}>
                        Show all {currentTab === "saved" ? "saved " : ""}
                        playlists
                      </Button>
                    </>
                  ) : currentTab === "saved" ? (
                    <>
                      <Heart className="size-8" />
                      <p className="text-foreground font-medium">
                        No saved playlists yet
                      </p>
                      <p className="text-sm">
                        Tap the heart on a playlist to save it on this device.
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => {
                          resetResults();
                          setCurrentTab("top");
                        }}
                      >
                        Browse top playlists
                      </Button>
                    </>
                  ) : (
                    <p>No playlists available right now.</p>
                  )}
                </div>
              ) : (
                <>
                  {showPodium && (
                    <PlaylistPodium
                      playlists={podiumPlaylists}
                      votes={clientVotes}
                      handleVote={handleVote}
                      isAdmin={isAdmin}
                      onSave={toggleSavePlaylist}
                      savedPlaylists={savedPlaylists}
                      playingId={playingId}
                      onTogglePlay={togglePlay}
                      onReport={setReportTarget}
                      reportedPlaylists={reportedPlaylists}
                      onReviewArt={setArtReviewTarget}
                      onEdit={openEditDialog}
                      onDelete={deletePlaylist}
                      onRefresh={refreshPlaylistMetadata}
                    />
                  )}
                  {showPodium && <VoteWeightBanner info={voteWeight} />}
                  <div className="relative grid grid-cols-1 gap-4 empty:hidden md:grid-cols-2">
                    <AnimatePresence initial={false} mode="popLayout">
                      {cardPlaylists.map((playlist, index) => (
                        <motion.div
                          key={playlist.id}
                          layout
                          initial={cardInitial}
                          animate={cardAnimate}
                          exit={cardExit}
                          transition={cardTransition}
                        >
                          <PlaylistCard
                            className="h-full"
                            playlist={playlist}
                            votes={clientVotes}
                            handleVote={handleVote}
                            isAdmin={isAdmin}
                            onDelete={deletePlaylist}
                            onEdit={openEditDialog}
                            onRefresh={refreshPlaylistMetadata}
                            onSave={toggleSavePlaylist}
                            isSaved={savedPlaylists.includes(playlist.id)}
                            rank={
                              currentTab === "top"
                                ? firstCardRank + index
                                : null
                            }
                            isPlaying={playingId === playlist.id}
                            onTogglePlay={togglePlay}
                            onReport={setReportTarget}
                            isReported={reportedPlaylists.includes(playlist.id)}
                            onReviewArt={setArtReviewTarget}
                          />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </>
              )}
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={handlePageChange}
              />
              {!showPodium && <VoteWeightBanner info={voteWeight} />}
            </TabsContent>
          </Tabs>
        </section>
        <RelatedArticles articles={relatedArticles} />
      </PageContainer>
    </>
  );
}

export async function sendVote(id, voteType, action, ssid) {
  if (voteType !== "upVote" && voteType !== "downVote") {
    throw new Error('Invalid voteType. Must be "upvote" or "downvote".');
  }

  if (action !== "increment") {
    throw new Error('Invalid action. Must be "increment".');
  }

  try {
    const response = await fetch("/api/vote-playlist", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id, voteType, ssid }),
    });

    if (response.status === 429) {
      return { throttled: true };
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      throw new Error(errorData?.message || "Failed to send vote");
    }

    const result = await response.json();
    devLog(`Vote successful: ${JSON.stringify(result)}`);
    return result;
  } catch (error) {
    devLog(`Error: ${error.message}`);
    throw error;
  }
}

const scoreOf = (playlist) => playlist.upVotes - playlist.downVotes;

const snapshotScores = (playlists) =>
  Object.fromEntries(
    playlists.map((playlist) => [playlist.id, scoreOf(playlist)]),
  );

const calculateVoteChange = (playlist, isUpvote, currentVote) => {
  let upVotesChange = 0;
  let downVotesChange = 0;

  if (isUpvote) {
    if (currentVote === "upVote") {
      upVotesChange = -1; // Undo previous upvote
    } else {
      upVotesChange = 1; // New upvote
    }
  } else {
    if (currentVote === "downVote") {
      downVotesChange = -1; // Undo previous downvote
    } else {
      downVotesChange = 1; // New downvote
    }
  }

  return {
    ...playlist,
    upVotes: playlist.upVotes + upVotesChange,
    downVotes: playlist.downVotes + downVotesChange,
  };
};

// Snapsnot taken 20240831
const dummyPlaylists = [
  {
    title: "Powerlifting Rage Music",
    description: "Motivational lifting openers then some metal",
    url: "https://www.youtube.com/playlist?list=PLZVm1XlK9BkSd5twQN4uDY-y8FUbxkXPM",
    categories: ["rock", "metal", "intense", "motivational", "podcast"],
    id: "eVDDfyth59mHnWWVBFdnZE",
    upVotes: 34,
    downVotes: 16,
    timestamp: 1725006025882,
  },
  {
    title: "Hype - Trap and Bass",
    description: "Aggressive trap and bass for the gym",
    url: "https://open.spotify.com/playlist/37i9dQZF1DX4eRPd9frC1m?si=ce782b11fefc412b",
    categories: ["electronic", "upbeat", "intense", "strength"],
    id: "f8T1QFW9A9bscNjni1G33g",
    upVotes: 1,
    downVotes: 0,
    timestamp: 1725006060415,
  },
  {
    title: "Racconti d'Estate - Original Motion Picture Soundtrack",
    description:
      "There are few World film composers that can boast the prolificacy of Piero Piccioni. ",
    url: "https://music.youtube.com/playlist?list=OLAK5uy_myfYEMJZdnomOl5IBtp2W6AFZIxkF3mxw",
    categories: ["chill", "warm-up", "retro", "weird"],
    id: "rubaiAp7YsB7DK36X5tTbw",
    upVotes: 0,
    downVotes: 0,
    timestamp: 1725011360464,
  },
  {
    title: "Chill the **** Out - Relaxing Vibes",
    description:
      "Just chill the **** out to our mix of relaxing hits. Tune in for tracks from Billie Eilish, Olivia Rodrigo, Taylor Swift and many many more! Chill Pop | Relaxing Pop | Chill Vibes | Lazy Sundays | Chilled Mix \n",
    url: "https://open.spotify.com/playlist/1jelEUwXFe9YeEjdAR3aC8",
    categories: ["pop", "chill"],
    id: "fHtWSBU8i5eUc9pjhnMcu9",
    upVotes: 139,
    downVotes: 35,
    timestamp: 1725005615635,
  },
  {
    title: "new edit",
    description: "sdf",
    url: "sdf",
    categories: [],
    id: "u2mCRXdNprNx1BhQBPhmJQ",
    upVotes: 0,
    downVotes: 0,
    timestamp: 1725006835566,
  },
  {
    title: "2024 Fire after the Jungle",
    description: "Some cool tracks that I like right now ",
    url: "https://music.youtube.com/playlist?list=PLG42MLa3uF3GjSjREOqUhFg786CQKQzhj",
    categories: ["hip-hop", "motivational", "strength", "retro"],
    id: "rXCuYT88sgzo3CAiiK6FMm",
    upVotes: 32,
    downVotes: 7,
    timestamp: 1725005977710,
  },
  {
    title: "Flavour Trip - House Music with Flavour",
    description:
      "'Where spicy grooves and tasty food set the mood' \n\nHi, we're Amii and Jimmi, two slow living DJ's catching as many flavours as possible on our trip.\n\nWe are premiering a new house mix from a different location every 4 weeks on Wednesday at 8pm CEST.",
    url: "https://www.youtube.com/playlist?list=PLfntQsWZoky36OX3Z9-Qy1D9BnwVqWNq9",
    categories: ["electronic", "house", "intense", "warm-up"],
    id: "rkPQLpwp2XUcGDeubzczJE",
    upVotes: 28,
    downVotes: 9,
    timestamp: 1725005984755,
  },
  {
    title: "Lord Of The Rings | Rohan | Ambience & Music | 3 Hours",
    description:
      "Greetings, fellow Middle Earth enthusiasts! This channel is dedicated to showcasing the awe-inspiring beauty of this magical world. Through our carefully crafted videos and immersive soundscapes, I strive to bring you the most captivating visuals and audio edits that capture the essence of Middle Earth.",
    url: "https://youtu.be/OmDPKojNNrg?si=H6OUaZX-4hk48xb7",
    categories: ["motivational", "strength", "warm-up", "weird"],
    id: "vDiTUcgcM2PpPNY83VDSMJ",
    upVotes: 20,
    downVotes: 0,
    timestamp: 1725005713972,
  },
  {
    title: "BeastMode Playlist",
    description: "Get your beast mode on!\n",
    url: "https://open.spotify.com/playlist/37i9dQZF1DX76Wlfdnj7AP?si=28f1d75a5eb042f4",
    categories: ["pop", "hip-hop", "upbeat", "intense", "cardio", "strength"],
    id: "vB2E15w9AaFg735QSL3ks3",
    upVotes: 20,
    downVotes: 0,
    timestamp: 1725005592377,
  },
];

const Pagination = ({ currentPage, totalPages, onPageChange }) => {
  if (totalPages <= 1) return null;

  const pages = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div className="flex flex-wrap items-center justify-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label="Previous page"
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage === 1}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      {pages.map((page) => (
        <Button
          key={page}
          aria-current={page === currentPage ? "page" : undefined}
          variant={page === currentPage ? "default" : "outline"}
          size="icon"
          onClick={() => onPageChange(page)}
        >
          {page}
        </Button>
      ))}
      <Button
        variant="outline"
        size="icon"
        aria-label="Next page"
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage === totalPages}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
};
