import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import Marquee from "@/components/magicui/marquee";
import { Quote } from "lucide-react";

/**
 * Dual-row marquee carousel displaying user testimonial cards.
 * The two rows scroll in opposite directions and pause on hover.
 */
export function Testimonials({}) {
  const firstRow = testimonialData.slice(0, testimonialData.length / 2);
  const secondRow = testimonialData.slice(testimonialData.length / 2);

  return (
    <section className="mt-24 md:mt-32">
      <div className="mb-10 text-center">
        <h2 className="text-2xl font-bold tracking-tight text-balance md:text-3xl">
          What Lifters Say
        </h2>
        <p className="text-muted-foreground mx-auto mt-3 max-w-2xl text-pretty">
          Built by lifters, for lifters. A few of the notes they&rsquo;ve sent
          us.
        </p>
      </div>
      {/* The mask fades both edges without needing to know the page background. */}
      <div className="relative flex w-full flex-col overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]">
        <Marquee pauseOnHover repeat={3} className="[--duration:70s]">
          {firstRow.map((testimony) => (
            <TestimonialCard key={testimony.name} testimony={testimony} />
          ))}
        </Marquee>
        <Marquee reverse pauseOnHover repeat={3} className="[--duration:80s]">
          {secondRow.map((testimony) => (
            <TestimonialCard key={testimony.name} testimony={testimony} />
          ))}
        </Marquee>
      </div>
    </section>
  );
}

// Internal card that leads with the quoted comment, then the avatar, name, and description.
function TestimonialCard({ testimony }) {
  const tier = getQuoteTier(testimony.comment);

  return (
    <figure
      className={cn(
        "bg-card text-card-foreground hover:border-primary/40 flex w-max min-w-52 flex-col gap-4 rounded-xl border p-5 shadow-sm transition-colors",
        tier.card,
      )}
    >
      <Quote
        className="text-primary/30 size-6 shrink-0 fill-current"
        aria-hidden="true"
      />
      <blockquote className={cn("text-pretty", tier.quote)}>
        {testimony.comment}
      </blockquote>
      <figcaption className="mt-auto flex items-center gap-3 border-t pt-4">
        <Avatar className="size-10">
          <AvatarImage src={testimony.avatarUrl} alt="" />
          <AvatarFallback className="bg-primary/10 text-primary font-semibold">
            {testimony.name.charAt(0)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="leading-tight font-medium">{testimony.name}</div>
          <div className="text-muted-foreground text-sm">
            {testimony.description}
          </div>
        </div>
      </figcaption>
    </figure>
  );
}

// The shorter the quote, the louder the type and the squarer the tile, so the
// rows mix headline-sized one-liners with quieter long reads.
const QUOTE_TIERS = [
  {
    maxLength: 20,
    quote: "text-4xl leading-none font-bold tracking-tight sm:text-5xl",
    card: "max-w-64",
  },
  {
    maxLength: 60,
    quote: "text-2xl leading-tight font-semibold tracking-tight sm:text-3xl",
    card: "max-w-72 sm:max-w-80",
  },
  {
    maxLength: 90,
    quote: "text-xl leading-snug font-medium",
    card: "max-w-72 sm:max-w-80",
  },
  {
    maxLength: 120,
    quote: "text-lg leading-snug",
    card: "max-w-72 sm:max-w-96",
  },
  {
    maxLength: Infinity,
    quote: "text-sm leading-relaxed sm:text-base",
    card: "max-w-72 sm:max-w-[26rem]",
  },
];

function getQuoteTier(comment) {
  return QUOTE_TIERS.find((tier) => comment.length <= tier.maxLength);
}

// Real comments from lifters, lightly paraphrased, first names only.
const testimonialData = [
  {
    name: "Emily",
    description: "Lifter chasing plate milestones.",
    comment:
      "I thought I'd accidentally signed up for a free trial of something. The analytics and visualizations are so much better than what you get with Hevy and Strong, even as a paid user.",
  },
  {
    name: "Ricky",
    description: "Chasing the 1,000 lb club.",
    comment:
      "Googled to see if something like this exists, turns out it did and you made it free! Absolutely perfect.",
  },
  {
    name: "Manny",
    description: "Online commenter, 25.",
    comment:
      "Just wanted to say this is such a cool site! exactly what I was looking for and very well put together.",
  },
  {
    name: "Paul",
    description: "Big four lifter.",
    comment:
      "Great job on the website. I like the calculators, they're good for setting targets.",
  },
  {
    name: "Stacey",
    description: "32, gym enthusiast.",
    comment: "I feel like I'm getting rewarded for going to the gym.",
    avatarUrl: "/avatars/avatar_stacey.jpg",
  },
  {
    name: "Jason",
    description: "Lifter and runner.",
    comment:
      "I'm enjoying the app, and I've noticed all the work going into it. It's great!",
  },
  {
    name: "Mac",
    description: "23, novice.",
    comment: "Love this.",
    avatarUrl: "/avatars/avatar_mac.jpg",
  },
  {
    name: "Chris",
    description: "54, returning lifter.",
    comment:
      "An amazing resource for any level of lifter. The site has a very professional, well-organized look that inspires confidence. I look forward to logging my lifts here for a long time.",
  },
  {
    name: "Tom",
    description: "Returning lifter.",
    comment:
      "I think you have something special here so I'll gladly champion this site for you!",
  },
  {
    name: "Alex P",
    description: "21, guy on Telegram.",
    comment: "This is sick. I love simple clean stuff like this.",
  },
  {
    name: "Hadi",
    description: "Lifter, introduced by a coach.",
    comment:
      "I really liked this site from the start. My coach showed it to us to track our progress and see our milestones. I especially like the 1,000 lb total.",
  },
  {
    name: "Mohamed",
    description: "Lifter.",
    comment: "It's a really nice way to visualize your lifts.",
  },
  {
    name: "Jerry S.",
    description: "32, powerlifter.",
    comment: "I trust putting my data into Google Sheets over other apps.",
    avatarUrl: "/avatars/avatar_jerry.jpg",
  },
  {
    name: "Michael",
    description: "CrossFit athlete.",
    comment:
      "Our CrossFit gym switched apps and I wanted a way to clearly see my history. This is pretty good at that.",
  },
  {
    name: "Poet",
    description: "Lifter.",
    comment: "I like that your service is free to use.",
  },
];
