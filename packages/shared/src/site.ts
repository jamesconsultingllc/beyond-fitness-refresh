const IMG = "https://img1.wsimg.com/isteam/ip/29020586-335f-44e1-834a-ec220d0bf812";
export const img = (file: string, w = 1200) => `${IMG}/${file}/:/rs=w:${w}`;

// Shopify manages the live catalog, stock and orders. API tokens stay server-side.
export const shopifyConfig = {
  storeDomain: "ug26vv-6x.myshopify.com",
  storefrontDomain: "shop.beyondphysicalfitness.com",
  apiVersion: "2026-10",
  country: "US",
  customerAccountUrl: "https://shop.beyondphysicalfitness.com/account",
  adminUrl: "https://ug26vv-6x.myshopify.com/admin",
} as const;

/**
 * Color-picker swatches for color names Shopify has no swatch color for, sampled from each
 * color's T-shirt photo. Shopify's swatch color wins; unlisted colors show their name.
 */
export const colorSwatches: Record<string, string> = {
  Black: "#2c2c2c",
  "Carolina Blue": "#9db9e9",
  Gold: "#e2b033",
  Green: "#2c593c",
  Maroon: "#552c32",
  Navy: "#2c3246",
  Orange: "#e66635",
  Pink: "#da688a",
  Purple: "#734b89",
  Red: "#ab2b38",
};

/**
 * The only hosts search engines may index. Every other host (dev, branch Previews, workers.dev,
 * localhost) is served with X-Robots-Tag: noindex (robots.ts). Update when the
 * production domain changes.
 */
export const indexableHosts = ["beyondphysicalfitness.com", "www.beyondphysicalfitness.com"];

export const siteOrigins = import.meta.env.DEV
  ? { public: "http://localhost:8080", admin: "http://localhost:8081" }
  : import.meta.env["BPF_BRANCH"] === "main"
    ? {
        public: "https://www.beyondphysicalfitness.com",
        admin: "https://admin.beyondphysicalfitness.com",
      }
    : {
        public: "https://dev.beyondphysicalfitness.com",
        admin: "https://admin-dev.beyondphysicalfitness.com",
      };

/**
 * Public Turnstile sitekeys for the contact form. Each Worker holds the matching
 * TURNSTILE_SECRET; the dev widget also covers localhost and branch Previews.
 */
export const turnstileSiteKey =
  !import.meta.env.DEV && import.meta.env["BPF_BRANCH"] === "main"
    ? "0x4AAAAAAG9daH5Eo46j6uMe"
    : "0x4AAAAAAG9dg9L7Ytx-1NOr";

/** Most of any single item a customer can put in the cart. */
export const MAX_QTY_PER_LINE = 10;

/** Browser and home-screen icons; both sites serve them from the repository's public folder. */
export const siteIconLinks = [
  { rel: "icon", href: "/favicon.ico?v=2", type: "image/x-icon" },
  { rel: "icon", href: "/icon-192.png?v=2", type: "image/png", sizes: "192x192" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=2", sizes: "180x180" },
];

/** Legacy Stripe settings retained only for historical orders and in-flight webhooks. */
export const checkoutConfig = {
  /** Stripe Shipping Rate IDs offered at checkout, in display order. */
  shippingRateIds: ["shr_0UfNHZLYESPKnWBq61yhMWVC"],
  /** Countries Checkout will ship to. */
  allowedCountries: ["US"] as const,
  /** How long an unpaid Checkout Session stays open (Stripe minimum is 30). */
  sessionTtlMinutes: 30,
};

/**
 * Stock tracking. Stock lives on each Stripe Price's metadata (`st_remaining_stock_quantity`);
 * Prices without it are unlimited. The Stripe webhook deducts it after paid orders.
 */
export const inventoryConfig = {
  /** Email an alert when an item's remaining stock drops to this or below. */
  lowStockThreshold: 3,
  /** Sender for stock alerts; must be on a Cloudflare Email Service sending domain. */
  alertFrom: "alerts@contact.beyondphysicalfitness.com",
};

export const contactConfig = {
  /** Must be on a Cloudflare Email Service sending domain; recipients are verified destinations. */
  from: "website@contact.beyondphysicalfitness.com",
};

export const emailConfig = {
  /**
   * Public site serving the images in the saved client email (docs/email-templates). Sent
   * emails keep loading from it, so change it only once the new domain serves the images.
   */
  imageOrigin: "https://www.beyondphysicalfitness.com",
};

export const site = {
  name: "Beyond Physical Fitness",
  phone: "214-455-7851",
  phoneHref: "tel:2144557851",
  email: "beyondphysicalfitness@gmail.com",
  address: "PO Box 382094, Duncanville, Texas 75138",
  trainerize: "https://www.trainerize.me/profile/beyondphysicalfitness/Natasha.Renette/",
  nutrition: "https://beyondphysical.herbalife.com/en-us/u",
  recommendedEquipment: "https://a.co/0gLX15K2",
  logo: img("BPF%20Logo%20Smaller.jpg", 1400),
  studio: img("Fitness%20Studio%20(2).jpg", 1400),
  aboutHero: img("c9f84ef0c211c96129762915f32da4fa.jpg", 1400),
  natasha: img("af8838354d88df0e18d84b18243aef8e.jpg", 900),
  q: img("4216c8b85a61f7998d2872e24c834c7e.jpg", 900),
  whyTrainVideo: "rIzRC5Czuo4",
  shoutOut: {
    url: "https://twitter.com/thebabyspotca/status/1494805815462703104",
    text: "Natasha and Q know you're worth it. Mind, body and spirit. Check out Beyond Physical Fitness for the family. https://t.co/kKvAWM8NaX #FitnessFriday @NatashaRenette",
  },
  packages:
    "https://img1.wsimg.com/blobby/go/29020586-335f-44e1-834a-ec220d0bf812/downloads/BPF%20Price%20Packages_.pdf",
  equipmentBundle: "https://trainerize.wrkoutstore.com/",
  waiver:
    "https://img1.wsimg.com/blobby/go/29020586-335f-44e1-834a-ec220d0bf812/downloads/Liability%20Waiver.pdf?ver=1795476996252",
  intake:
    "https://img1.wsimg.com/blobby/go/29020586-335f-44e1-834a-ec220d0bf812/downloads/e69b459d-65f9-4380-a4f6-90782a467383/BPF%20PT%20Intake%20Form.pdf?ver=1795476996252",
  social: [
    { label: "Facebook", href: "https://www.facebook.com/beyondphysicalfitness" },
    { label: "Instagram", href: "https://www.instagram.com/beyondphysicalfitness" },
    { label: "LinkedIn", href: "https://www.linkedin.com/in/natasha-handy-01390a42/" },
    { label: "TikTok", href: "https://www.tiktok.com/@beyondphysicalfitness" },
    { label: "X", href: "https://www.x.com/natasharenette" },
    { label: "Yelp", href: "https://www.yelp.com/biz/beyond-physical-fitness-duncanville" },
  ],
};

export const nav = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/pricing", label: "Training Packages" },
  { to: "/testimonials", label: "Testimonials" },
  { to: "/gallery", label: "Gallery" },
  { to: "/shop", label: "Shop" },
  { to: "/contact", label: "Contact" },
] as const;

const trainerizeCheckout = (planGUID: string) =>
  `https://www.trainerize.me/checkout/beyondphysicalfitness/Natasha.Renette?planGUID=${planGUID}&mode=checkout`;

export const trainingPricing = {
  packages: [
    {
      id: "individual",
      title: "Individual",
      image: "/images/pricing/individual.jpg",
      description: "One-on-one personal training.",
      costLabel: "Monthly cost",
      plans: [
        {
          sessions: 4,
          frequency: "Once",
          halfHour: "$175",
          hour: "$313",
          halfHourCheckout: trainerizeCheckout("30a6b526321b4acda400c67ece8eda0b"),
          hourCheckout: trainerizeCheckout("aaf37901163b4bb6ad12c727941b40ed"),
        },
        {
          sessions: 8,
          frequency: "Twice",
          halfHour: "$304",
          hour: "$548",
          halfHourCheckout: trainerizeCheckout("a422f90bd2164281af973b35e0d30311"),
          hourCheckout: trainerizeCheckout("976b1b9d3e244ad5bae6f3531cb3f7ba"),
        },
        {
          sessions: 12,
          frequency: "Three times",
          halfHour: "$391",
          hour: "$705",
          halfHourCheckout: trainerizeCheckout("7082d8bb2af74793974aa574b1a2f44d"),
          hourCheckout: trainerizeCheckout("c82d2b72091c49ffa6ea4773cd85df5a"),
        },
      ],
    },
    {
      id: "partner",
      title: "Partner",
      image: "/images/pricing/partner.jpg",
      description: "Personal training with a partner.",
      costLabel: "Monthly cost per person",
      plans: [
        {
          sessions: 8,
          frequency: "Twice",
          halfHour: "$218",
          hour: "$391",
          halfHourCheckout: trainerizeCheckout("5f653d0b2a9c40b6a2bc08f5f9b09e88"),
          hourCheckout: trainerizeCheckout("c96bac7cc2ab4a5c86a0ead6f899ebb3"),
        },
        {
          sessions: 12,
          frequency: "Three times",
          halfHour: "$288",
          hour: "$517",
          halfHourCheckout: trainerizeCheckout("ef4aca033bd94d4c827701807ab3b164"),
          hourCheckout: trainerizeCheckout("937c483dfc6c4d74aba25ad727bdad11"),
        },
      ],
    },
    {
      id: "group",
      title: "Group",
      image: "/images/pricing/group.jpg",
      description: "Personal training together as a group.",
      costLabel: "Monthly cost per person",
      plans: [
        {
          sessions: 8,
          frequency: "Twice",
          halfHour: "$191",
          hour: "$345",
          halfHourCheckout: trainerizeCheckout("b00c68e8cf8b474da268f9c9de29d3ba"),
          hourCheckout: trainerizeCheckout("faba2e4b305d4477bea3f46b94f81a1e"),
        },
        {
          sessions: 12,
          frequency: "Three times",
          halfHour: "$248",
          hour: "$446",
          halfHourCheckout: trainerizeCheckout("4c9796704ba04cacbe1ff80da2d5bb05"),
          hourCheckout: trainerizeCheckout("e8b131de9c0f4a4f891fef7130849c17"),
        },
      ],
    },
  ],
  singleSession: "A single individual personal training session is $49 (30 minutes only).",
  singleSessionCheckout: trainerizeCheckout("7c90d406e18842ddb65371025b394ef1"),
  notes: [
    {
      title: "Measurement consultations",
      text: "Measurement consultations are $60.",
      checkout: trainerizeCheckout("433c0441ffae43e68b216309caadcf77"),
    },
    {
      title: "Youth & senior savings",
      text: "Take 10% off personal training for children under 18 and seniors over 64.",
    },
    {
      title: "Off-site training",
      text: "Add a minimum $10 premium per session, per person for off-site training.",
    },
  ],
};

export type ClientTestimonial = {
  name: string;
  id?: string;
  relatedVideoId?: string;
  kind: string;
  quote?: string;
};

export const writtenTestimonials = [
  {
    name: "Lena L.",
    quote: `"I train with Natasha at Beyond Physical Fitness and love it. She is a wonderful trainer who has an amazing rapport with her clients. I am not a person who loves going to the gym but she makes it fun and customizes my workout to fit my needs. I can definitely say that I have benefited in body and mind in my experience at Beyond Physical Fitness."`,
  },
  {
    name: "Byron B.",
    quote: `"I did personal training from Sept 2016-Feb 2017. One of my church members started going. He was already a relative average size guy. After seeing his transformation into a younger version of "Sidney Poitier" in about 9 months (at time he was about 67) I decided to sign up because I wanted what he had and my goal was to find a better way to fix my own individual workout plan that was not working. At my best guess depending on the time and place of stepping on a scale, I was anywhere from 270-280. My height 6'2" actually masked me being way overweight. Taking the stairs at work was a challenge everyday. After going through my personal training and changing my eating habits, I was able to get down to 253. My energy increased, I got stronger, and found muscle mass I had in high school. My goal is still 230 and I should be there by January 2018. Working out is a lifestyle change. Personal training will help you get there. The key is to be patient and the change will come"`,
  },
  {
    name: "Jewel M.",
    quote: `"As of April 2017 I have been a client of Beyond Physical Fitness and Natasha Renette for 2 years. At age 66 I began a regular and rigorous routine of physical exercise under the direction and supervision of Natasha at the BPF location in Duncanville. Initially, the 30 minute sessions, 3 times per week were a real challenge. The good news is: I got amazing results right from the start. I lost approximately 7 pounds in the first 90 days. Natasha was a consistent and very professional coach and motivator. I got no pity for my age. I soon began to notice that my clothes sizes were dropping. During the 2 year period I have dropped a total of 3 suit sizes (from 44R to 38 slim fit). My weight has reduced by almost 25 pounds and has maintained while growing in muscle mass. A real surprise for someone who is now 68 with biceps for the first time in my life. I now mow and maintain my own lawn for the first time in 20 years. A highpoint in my work with Natasha was last year when, for the first time in my life, I was able to run 1.25 miles nonstop. I am pleased that I have been an inspiration for several friends and church members to join the gym and start working out in their senior years. I'm obviously sold on the gym and its staff."`,
  },
  {
    name: "Yolanda M.",
    quote: `"Last summer, I was sitting in my room, meditating on how I could be a better steward of my body. I was seeing positive results from medical treatment. I knew that exercise was contributing to those positive results. A friend told me about Natasha. I read about Natasha and Beyond Physical Fitness (BPF) on the internet. In the back of my mind, I thought it would be nice to have someone help me. However, the thought seemed so remote and I thought that I couldn't afford it anyway. However, I didn't totally dismiss the thought of getting some help. The expressive cartoon avatar that I created for myself, at the beginning of the new year, has a slogan that says, 'New year, new me.' Natasha's name came up again at the beginning of the new year. A friend mentioned that she had contacted Natasha and signed up for workout sessions. My friend was very pleased with the training sessions. I decided to send an email inquiry to Natasha. She promptly and pleasantly replied. She gave me additional information that was very helpful. Subsequently, another friend mentioned that she and her husband workout with Natasha and are pleased with their training sessions. I decided to 'give it a try'. God has worked things out so smoothly for me...(HE does all things well Mark 7:37) My work schedule has changed, so that it is convenient for me to have workout sessions with Natasha and BPF is close. I am amazed that I never feel sore when I finish my training sessions. I am learning so much from Natasha. I like the equipment at BPF. I like the atmosphere of BPF. I am learning the correct form for exercising. Natasha is personable, patient, encouraging, and polite. I was hoping that I would see results from my training sessions. However, I am pleasantly surprised how quickly I am seeing results and that is encouraging. I look forward to going to my training sessions. I feel great after each session. I am thankful for the results I have seen in this short time frame and I look forward to continued positive results. I am now wearing clothes that I 1) haven't worn in years and 2) was ready to give away because they were too small. I'm enjoying my 'new' old clothes. I have taken some pants to get them cut down due to the inches that I have lost. What a blessing. 'He does all things well' I am thankful for my connection with Natasha and BPF. 'We have not because we ask not. James 4:3' I am asking (praying) for and looking forward to continued success"`,
  },
  {
    name: "Heidi M.",
    quote: `"Wow, I don\u2019t know where to start in recommending Natasha\u2026this was my first experience with a personal trainer, and I feel so fortunate to have found Natasha. I think what holds most people back from getting a personal trainer is the expense\u2026however, having worked out with Natasha for over 2 months now, I can honestly say that it is one of the most important decisions of my life. I only wish that I had done it sooner. She is worth her weight in gold!!! After years of knee injuries and four consecutive births, my body was feeling weak and run-down. Natasha has been incredibly conscientious of my injuries and limitations, yet challenged me more than I have ever been challenged before. Our workouts are always different, so you avoid the monotony that you often feel when you go to the gym. She has taught me how to use weights, machines, and my body alone to strengthen and slim. I am truly amazed at how much stronger I\u2019ve become and I\u2019ve lost almost 20 pounds! After 2 months of working out, I lost almost 5 inches around my waist. I feel so much stronger and energetic. Maybe most importantly, working out with Natasha has helped me be consistent about working out and eating well. I am one of those people that will make a good run at eating right and working out, all to fall off of the wagon 3 weeks later and go running into the other direction, namely the direction of the nearest bakery!!! I have been going through this cycle since the birth of my second child 5 years ago. The more weight I would gain, the harder it seemed to stick with anything b/c I felt hopeless. Natasha has helped me break this cycle \u2013 hopefully for good! Thank you, Natasha\u2026I am more grateful than you know!!!"`,
  },
  {
    name: "Kittie B.",
    quote: `"I feel so GOOD! It's only been 2 months of training and already my body is changing...When I first started, even though I felt determined to be more fit, it was emotionally hard to show up at the gym looking like I do. I've completely overcome that in the short time we've been working together! I love feeling good and I actually look forward to my time at the gym. One of the fringe benefits has been the change in my skin: smoother and more hydrated! I'm looking forward to continuing our sessions and I thank you for caring and being a part of my goal to physically be the best I can be!"`,
  },
  {
    name: "Jasmine G.",
    quote: `"I am 16 years old. I have lost 35 pounds while working out with Natasha. I have gone from a size 19 to 14 pants size. My starting weight was 213 and today my weight is 178 lbs. Feel the pain now, LOVE how you look after"`,
  },
  {
    name: "Taneka S.",
    quote: `"I have not worn shorts in 2 years and guess what, I rocked them yesterday!!! Thanks Tasha"`,
  },
  {
    name: "Ursela M.",
    quote: `"Since working out with Natasha I have lost 10 lbs in 2 weeks!"`,
  },
  { name: "Keira B.", quote: `"I went shopping for SMALLER pants!"` },
  {
    name: "James A.",
    quote: `"I worked out with Natasha for 6 weeks with a promotion the gym was having...The sessions were only 30 minutes but she made sure we used all of that time. In the 30 minute sessions I felt that Natasha gave me a work out that I didn't get when I was at the gym for more than an hour. Natasha's work out plan seemed to be specific to what I wanted to accomplish and was not just a generic work out plan for anyone, and that is what I liked most...During the 6 weeks of training with Natasha, I lost about 16 pounds and noticed my clothes were fitting much better...Natasha helped put me back on the right track to living a more healthy and fit life. I have kept up with my work outs and healthy eating and have seen more weight loss and feel healthier. I think Natasha is an excellent personal trainer and has the attitude and knowledge to be able to motivate anyone to help get them to their fitness and health goals."`,
  },
  {
    name: "Pancie F.",
    quote: `"Natasha, Just wanted to drop you a few lines about how GREAT I am looking. I have lost so much weight and I can't believe it. When I came to you I was wearing sizes 12-14. Now I am wearing a size 8 and my 10s are falling off of me..."`,
  },
  {
    name: "Lynn P.",
    quote: `"I was diagnosed with diabetes in July 2004. I took about a week to feel sorry for myself, then began to follow the instructions given by my physician. Number one was to eat right. Number two was exercise. Thank God for Natasha. I began w/ Beyond Physical Fitness at a size 12. I now wear an 8. My diabetes is under control & I've never been healthier or looked better. You, your friends, and family will see the difference. If you're looking for an exercise program, look at Natasha first. Start now!"`,
  },
  {
    name: "Karen O.",
    quote: `"I have always been athletic but never realized I played organized sports out of shape. I feel absolutely great! I receive compliments from peers, friends and family constantly." After 3 months of personal training, she lost 13.5 pounds.`,
  },
  {
    name: "Crystal M.",
    quote: `"I love the workout & I feel great after I get done & I've lost 11 and a half pounds in 7 weeks!"`,
  },
  {
    name: "Becki W.",
    quote: `"I lost 9 pounds in 3 and a half weeks! I love it!" After 3 months of personal training, she lost a total of 25.5 pounds.`,
  },
  {
    name: "Zena J.",
    quote: `"Before I began my workout routine with Ms. Handy, my blood pressure was high, I was borderline diabetic, and I had been diagnosed as anemic. After three months of strenuous weight training and physical cardio fitness, my health report came back excellent with no signs of diabetes or anemia and my blood pressure is back to normal with managed care."`,
  },
  {
    name: "Demetria B.",
    quote: `"Natasha's great attitude keeps me motivated. Telling me to pray when I am having difficulty was awesome & changed my life!"`,
  },
  {
    name: "Lemetria B.",
    quote: `"Natasha is great. I always enjoy her workouts no matter what it looks like."`,
  },
  {
    name: "Yolanda R.",
    quote: `"Natasha, thank you for working with me during the last month. My experience of these personal training sessions really was one "Beyond Physical Fitness." As you know, my brother was diagnosed with cancer shortly after I started training with you. My normal coping mechanism is to eat out of control during times of stress. Working out with you allowed me to experience your wonderful Christian and caring compassion. Exercising allowed me to relieve some stress and to not gain an inordinate amount of weight. Although I didn't lose a significant amount of weight or inches, I am grateful that by working out with you I was able to acquire more muscle strength and flexibility, in addition to endurance and ability to relieve stress. Thank you, thank you, thank you. I love you"--Yoli.`,
  },
];

export const testimonials: ClientTestimonial[] = [
  { name: "Kelvin T.", id: "WeSDMy6zQPI", kind: "On-Demand" },
  { name: "Nicole T.", id: "6lGjv4FPe7Q", kind: "Personal Training" },
  { name: "Thuy C.", id: "JTlIo7Ac04U", kind: "Personal Training" },
  { name: "Shawana C.", id: "LAUp20BVI-g", kind: "Personal Training" },
  { name: "Gwen C.", id: "B3NAVmX5Oj4", kind: "On-Demand" },
  { name: "Adrian T.", id: "DEu9C-t-JJI", kind: "Personal Training" },
  { name: "Max T.", id: "Xf1IYamTGJ0", kind: "Personal Training" },
  { name: "Lannetta A.", id: "ic7UIk5nKi4", kind: "Personal Training" },
  { name: "Kim L.", id: "JolItuBj-Rg", kind: "Personal Training" },
  { name: "Wassan G.", id: "AxVgesR7Tls", kind: "Personal Training" },
  { name: "Sequetta M.", id: "-nEf4S0Hfjk", kind: "Personal Training" },
  { name: "Ugunda W.", id: "DRQTAAXVdQ0", kind: "Personal Training" },
  { name: "Sandra M.", id: "P6mSoZd_6Dc", kind: "Personal Training" },
  { name: "Yolanda M.", id: "JrSwB499tug", kind: "Personal Training" },
].map((video) => {
  const written = writtenTestimonials.find((story) => story.name === video.name);
  return written ? { ...video, quote: written.quote } : video;
});

export const writtenStories: ClientTestimonial[] = writtenTestimonials.map((written) => {
  const video = testimonials.find((story) => story.name === written.name);
  const story = { ...written, kind: "Personal Training" };
  return video?.id ? { ...story, relatedVideoId: video.id } : story;
});

export const scriptures = {
  home: {
    reference: "Philippians 4:13",
    text: "I can do all things through Christ who strengthens me.",
  },
  about: {
    reference: "I Timothy 4:7-8",
    text: "Train yourself to be godly. For physical training is of some value, but godliness has value for all things, holding promise for both the present life and also for the life to come.",
  },
  testimonials: {
    reference: "I Corinthians 6:19-20",
    text: "Or do you not know that your body is a temple of the Holy Spirit who is in you, whom you have from God, and that you are not your own? For you have been bought with a price: therefore glorify God in your body.",
  },
  gallery: {
    reference: "I Corinthians 9:24",
    text: "Do you not know that those who run in a race all run, but only one receives the prize? Run in such a way that you may win.",
  },
};

export const aboutContent = {
  mission:
    "Beyond Physical Fitness (est. 2004 by Natasha Renette) is the beginning of taking physical, mental and spiritual health to the next level! Beyond Physical Fitness was founded on the belief that taking care of your body is pleasing in God's sight (I Corinthians 6:19-20.) The goal of Beyond Physical Fitness is to merge mental toughness and holistic wellness with fitness at a professional level. Environment plays a profound role in the Beyond Physical Fitness experience. The weight-lifting facilities provide the perfect setting for those seeking personal training free of needless distractions. Clients will enjoy the one on one attention that they need in order to obtain their goals.",
  trainers: [
    {
      name: "Natasha Renette",
      role: "Owner & CEO, Certified Personal Trainer",
      img: site.natasha,
      bio: [
        "Natasha Renette, Certified Personal Trainer is the owner and CEO of Beyond Physical Fitness in Dallas, TX. A sports lover, she grew up excelling in basketball, soccer, and track & field. Natasha received both academic and basketball scholarships at Tyler Junior College, and continued on to receive her Bachelor Degree in Kinesiology from the University of Texas at Arlington. She has a knowledge and passion for building bodies and has been personal training since 2001. Natasha currently holds her Personal Trainer Certification through AFAA with additional certificates in Midlife Fitness for Women, Injury Prevention & Exercise Progression, Metabolic Connection to Obesity, Multiple Client Training, Nutrition Fundamentals, Senior Fitness and more. Natasha works with clients of all ages from youth to senior citizens. She also works around clients with limitations as she has had her fair share of injuries from athletics. Natasha has trained numerous clients of all health and fitness levels over the years and has helped individuals to the path of fat reduction and healthy living.",
      ],
    },
    {
      name: 'DeQuinton "Q" Daniel',
      role: "Kinesiotherapist, CPT",
      img: site.q,
      bio: [
        'DeQuinton "Q" Daniel has worked as a seasoned Kinesiotherapist at the Dallas VA Medical Center since 2008, where he has specialized in the rehabilitation of veterans with complex physical and psychosocial conditions. He holds a Bachelor of Science in Kinesiology from the University of North Texas and is a Certified Personal Trainer (CPT), Master Fitness Specialist (Cooper Institute), and is Kettlebell Certified (National Exercise Trainers Association). As a registered Kinesiotherapist, Q has advanced expertise in designing rehabilitation programs, weight management, and fitness strategies.',
        "Growing up excelling in football, Q developed a lifelong passion for bodybuilding, strength training, and improving speed and agility. Motivated from losing family members to health struggles, he is an advocate for healthy lifestyles and educating people about healthy alternatives. He applies this knowledge in his work, creating customized therapeutic movement plans for veterans with conditions like PTSD, substance abuse, and chronic physical issues. His experience includes leading programs like M.O.V.E. (Movement for Obese Veterans Everywhere) and providing one-on-one care for veterans with special needs, such as those recovering from strokes or managing Parkinson's disease.",
        "Recognized for his dedication to veteran health, Q has earned multiple accolades and certifications in areas like Senior Strength & Conditioning, Weight Management, and Fall Risk Management for Medically Complex Patients. He continues to make a meaningful impact in kinesiology, rehabilitation, and fitness.",
      ],
    },
  ],
};

export const galleryGroups = (
  [
    {
      title: "The Results",
      files: [
        [
          "Angela%20Massey%20Front.png",
          "Side-by-side front views of a client in black and burgundy workout tops against a colorful mural",
        ],
        [
          "Angela%20Massey%20Side.png",
          "Side-by-side profile views of a client in black and burgundy workout tops against a colorful mural",
        ],
        [
          "Gwen%20Cagnolotti%20Side.png",
          "Side-by-side profile views of a client in a cap and then glasses against a colorful mural",
        ],
        [
          "a2d0587ad1bd966d815a48531ed3b7f2.jpg",
          "Front-view comparison of a client in workout clothes, labeled June 21st and August 13th",
        ],
        [
          "a54664dd74898962efb318a90a40a3f9.jpg",
          "Profile-view comparison of a client in workout clothes, labeled June 21st and August 13th",
        ],
        [
          "a91c919a005456fcef4d093a90bee00e.jpg",
          "Rear-view comparison of a client in workout clothes, labeled June 21st and August 13th",
        ],
        [
          "9811ad88535c679afe8100b3b3c68a52.jpg",
          "Side-by-side front views of a shirtless client wearing tan and then dark shorts",
        ],
        [
          "0835e1e6c34712b00c149d03018729c4.jpg",
          "Side-by-side profile views of a shirtless client wearing tan and then dark shorts",
        ],
        [
          "1eb32ac8bf5035a48714fef1bbc4c39c.jpg",
          "Side-by-side rear views of a shirtless client wearing tan and then dark shorts",
        ],
        [
          "2296715e1d53310968f802a47e1f91a9.jpg",
          "Side-by-side portraits of a client holding a basketball and then standing in a red T-shirt",
        ],
        [
          "BNA%201.jpg",
          "Side-by-side front views of a client in blue and then black basketball shorts",
        ],
        [
          "BNA%202.jpg",
          "Side-by-side rear views of a client in blue and then black basketball shorts",
        ],
        [
          "05bc52e883487c3ae764f7eab3c9a4ad.jpg",
          "Side-by-side rear views of a client in teal shorts and then black leggings",
        ],
        ["BNA%203.jpg", "Side-by-side rear views of a client in white and then blue workout tops"],
        [
          "BNA%204.jpg",
          "Side-by-side rear views of a client in red and then pale blue workout tops",
        ],
      ],
    },
    {
      title: "The Community",
      files: [
        [
          "309db49e5401be8fb2c4ad3430703438.jpg",
          "Workout group posing together on a grassy sports field",
        ],
        [
          "e8a119c1d9197d7ebb16466f7fc96430.jpg",
          "Group doing wall sits and standing exercises outside the studio",
        ],
        [
          "153a4a7b2f679fc1082a361ebddd4f42.JPG",
          "Group exercising on mats and standing near the studio entrance",
        ],
        [
          "c08cc01082d9d152ae2f9d37074ecf6a.jpg",
          "Clients doing wall sits beneath the studio windows",
        ],
        [
          "e09385955c271f7342478fe7294d1c71.jpg",
          "Row of clients in orange and blue shirts holding forearm planks on mats",
        ],
        [
          "e433108c74f1c0634397ca7e16b0e6ef.jpg",
          "Side view of a group holding forearm planks on studio mats",
        ],
        [
          "b784af68a625cee080e6b4935e5352c5.jpg",
          "Three clients in blue shirts holding forearm planks",
        ],
        [
          "f2b2b04232b25e79fba3865da6896f15.JPG",
          "Partners sitting opposite each other on mats with their hands raised",
        ],
        [
          "1c286660d3f6cf7269f23b6d7f7a53b5.JPG",
          "Clients performing seated exercises on mats near the treadmills",
        ],
        [
          "9d3acd95b3efb9dfda34040c66e845d3.JPG",
          "Group exercising with dumbbells and a bench outside the studio entrance",
        ],
        [
          "e8c55fadc994a445436e9b4094bf5e6a.JPG",
          "Outdoor workout with a client holding battle ropes and others stretching",
        ],
        [
          "6606266ddc22f36778dd4eb6f1c74c46.jpg",
          "Three clients holding wall sits along the brick studio storefront",
        ],
        [
          "f18b5473aa1db8531c988222eb48ae8c.JPG",
          "Client in a gray shirt holding up both arms beside gym equipment",
        ],
        [
          "7b0483b975ab3df10dfc5dbe6643954b.JPG",
          "Two people standing beside a hanging punching bag in the studio",
        ],
        [
          "56629d5d22fbfaebf60ecf40003f9c43.JPG",
          "Client in an orange shirt holding a plank with feet on a blue exercise ball",
        ],
        [
          "d778212b9bfbe55c11bc6f5c818bbcfc.JPG",
          "Client leaning forward while holding suspension-training straps",
        ],
        [
          "103337d6dca505d12ea05768e1dd6847.JPG",
          "Seated client holding dumbbells at shoulder height",
        ],
        [
          "c4e4dfd0fdd42f5d524f833d79f634ef.JPG",
          "Client in a pink shirt seated at a leg-press machine",
        ],
        [
          "c94d8ef728660f015053df1699884584.JPG",
          "Client in a yellow top holding a tire overhead while squatting",
        ],
        [
          "56968a9b8f119d49d19965761e373e1a.JPG",
          "Client performing a push-up with hands on a balance trainer",
        ],
        [
          "c7e0245e523db310373b1bdecc3b6193.JPG",
          "Client in a gray shirt and white shorts holding a cable-machine bar",
        ],
        [
          "4ba532984a53c496bd5fccdbb6e0ccb5.JPG",
          "Client in a green shirt seated at a leg-extension machine",
        ],
        [
          "58439a0ebaf024f1c3fdfbe6b90a931b.JPG",
          "Client in a pink top holding a dumbbell overhead in a lunge",
        ],
        [
          "85a841f152b8f076856865c6152c9c53.jpg",
          "Client seated on a workout bench with a towel over one shoulder",
        ],
        [
          "94cfa888a33ad7daee2aec096d9e31c5.jpg",
          "Client in an orange BPF shirt holding cable handles with both arms raised",
        ],
        [
          "0a355c19dba3d1a3f5bdd6e51014bf23.JPG",
          "Client in a black shirt holding a cable attachment in front of the body",
        ],
        [
          "9592171f067c5459a748933321277550.JPG",
          "Client pushing a large tire upright on the grass beside a sidewalk",
        ],
        [
          "14228aadfc478a64d25a28e3a77cea33.JPG",
          "Client in a black BPF shirt curling a dumbbell beside the weight rack",
        ],
        [
          "9a9d458c90edea4954eaa01d936504da.JPG",
          "Client in a purple top holding a bar at a cable machine",
        ],
        [
          "a67c69c9a6009d96ac97f1530bf5c894.JPG",
          "Client in a red and gray shirt walking on a treadmill",
        ],
        [
          "bb7926f60646cd1e4fff4c14af8096e5.JPG",
          "Client in a pink shirt extending both legs on a leg-press machine",
        ],
        [
          "4e328ede702d24788fd72daef9dc228a.JPG",
          "Client lying on a mat holding a dumbbell in each hand above the chest",
        ],
        [
          "81583115e6b60bc0826dd514d3780ddd.JPG",
          "Client standing at a cable machine with a bar held at waist height",
        ],
        [
          "e1c3a9cecf11f3b1028513921957e413.JPG",
          "Client lying on a bench beneath a loaded barbell",
        ],
        [
          "51379bca55befac774bd23dbc85c50ea.JPG",
          "Kneeling client holding cable handles with arms extended to the sides",
        ],
        [
          "5099e098c17620e5adfe6eadac67dd72.JPG",
          "Client in a gray shirt lifting a large tire on the grass",
        ],
        [
          "5c7f71b7b3b6d961d8ab6897424f9cc4.jpg",
          "Client leaning forward with both hands gripping suspension-training handles",
        ],
        [
          "51575225507ab4af6a9760ce174c60ee",
          "Client holding a barbell across the front of the shoulders near a dumbbell rack",
        ],
      ],
    },
    {
      title: "The Trainers",
      files: [
        [
          "f0baa32398d84245b1da8b2cfee44f18.jpg",
          "Two trainers posing together, one holding dumbbells at shoulder height",
        ],
        [
          "53cd4884fafb5e5c054c6dc858468aac.jpg",
          "Trainer in a teal top holding two dumbbells at shoulder height",
        ],
        [
          "36599f99351c0d0dea1032ade602b87f.jpg",
          "Trainer in a teal top looking down while curling a dumbbell",
        ],
        [
          "4216c8b85a61f7998d2872e24c834c7e.jpg",
          "Trainer posing with arms crossed in a yellow Beyond Physical Fitness shirt",
        ],
        [
          "5b5dbd7c53c2ae4a93a2673ae3d23d97.jpg",
          "Trainer holding out the logo on a yellow Beyond Physical Fitness shirt",
        ],
        [
          "680fa6bb86330cfc44e53c0edc76f18e.jpg",
          "Two gym photos of a trainer seated by dumbbells and standing with a curl bar",
        ],
        [
          "9d5b1db971b8c25c5c47ad89206585e7.jpg",
          "Trainer gripping a sledgehammer in front of another trainer beside a large tire",
        ],
        [
          "7b0263aa70da4e915372b181b0a54dcc.jpg",
          "Two trainers standing on opposite sides of a large upright tire",
        ],
        [
          "1fd0935afb7814576a32932924200ecc.jpg",
          "Two trainers resting their hands on a large upright tire in the gym",
        ],
        [
          "146a8f6de381354049addeb4d76c9418.jpg",
          "Trainer posing with a sledgehammer while another sits on a large tire behind",
        ],
        [
          "44e49cd6f8847af7179c558b20bb7d8e.jpg",
          "Trainer looking down at a sledgehammer with another trainer seated on a tire behind",
        ],
        [
          "e53bd73e824f496b6a936ac628c2d041.JPG",
          "Black-and-white photo of a trainer stretching a leg beside stadium bleachers",
        ],
        [
          "54f9f6755637deb60a4ce0853f2f02b7.jpg",
          "Trainer in a navy workout outfit reaching both arms overhead in the gym",
        ],
        [
          "642bc656621428fdd00601ff8cb7f72d.jpg",
          "Trainer in black and yellow workout clothes holding one fist forward",
        ],
        [
          "8becd02880b7aa92b19e26727b628d96.jpg",
          "Trainer crouching behind a large tire on the gym floor",
        ],
        [
          "6d9a72e788b0014f17de60bb5ba58c0e.jpg",
          "Trainer squatting on grass while moving battle ropes beside a brick wall",
        ],
      ],
    },
  ] satisfies { title: string; files: [string, string][] }[]
).map(({ title, files }) => ({
  title,
  images: files.map(([file, alt]) => ({
    src: img(file, 1200),
    alt,
  })),
}));

export const equipment = {
  title: "Beyond Physical Fitness Recommended Equipment",
  intro:
    "When it comes to a great workout and health journey, there's nothing more important than having the proper equipment. See all of our favorite fitness tools and gadgets below to start your home gym today!",
  galleryTitle: "Everything Included in the BPF Starter Bundle",
  images: (
    [
      ["BodySport_AerobicStep_2_1024x1024.webp", "BodySport aerobic step"],
      ["p_1080_790-00143-00_1.jpg", "Fitness equipment from the BPF starter bundle"],
      ["ZRYM14BLK-YogaMat-Blk_1024x1024.webp", "Black yoga mat"],
      ["BOSUNG-Homefrontcopy2.webp", "BOSU home balance trainer"],
      ["TRX-Home2-labeled_700x.webp", "TRX home training system"],
      ["TRX5-21-21v23500_R2_700x.webp", "TRX training equipment"],
      ["ResistanceBands_1_720x.webp", "Resistance bands"],
      ["A90HipBands_720x.webp", "A90 hip bands"],
      ["PowerMax-Stand.webp", "PowerMax equipment stand"],
      ["s-l1600.jpg", "Home gym equipment from the BPF starter bundle"],
    ] as const
  ).map(([file, alt]) => ({ src: img(file, 1200), alt })),
};
