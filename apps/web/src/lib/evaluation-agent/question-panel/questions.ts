// The question bank of the Jev question panel, exactly as tested on 2026-12-14
// (judge-experiment/2026-12-14-final-result: 20 shared fact questions and each
// default judge's own questions, the rubric part each one sits under, and each
// judge's weights for the shared questions). Every level is read on its own and
// levels run worst to best. Changing a word here changes what Jev answers, so
// re-test on the graded decks before editing.

export const QUESTION_PANEL_BANK_VERSION = 'jev-questions-2026-12-14'

/** Appended to every question, as in the test. */
export const QUESTION_PANEL_GUIDE = 'Answer from what the pitch deck actually shows. If unsure between two options, choose the lower one.'

export type PanelPartId = 'novelty' | 'market' | 'solution' | 'team'

/** The rubric every judge shares. Judges differ in the questions behind each part and in how much each part counts. */
export const PANEL_PARTS: ReadonlyArray<{ id: PanelPartId; name: string }> = [
  { id: 'novelty', name: 'Novelty' },
  { id: 'market', name: 'Market' },
  { id: 'solution', name: 'Solution' },
  { id: 'team', name: 'Team' },
]

export type PanelQuestion = {
  id: string
  /** A rubric part id of the bank: one of PANEL_PARTS in the default bank. */
  part: string
  /** Short label shown in reports. */
  label: string
  question: string
  /** Answer levels, worst first. */
  levels: readonly string[]
}

export const PANEL_QUESTIONS: readonly PanelQuestion[] = [
  {
    id: 'n1',
    part: 'novelty',
    label: 'Named alternatives',
    question: 'Which existing alternatives does the deck name?',
    levels: [
      'None',
      'Only a generic category ("other apps", "traditional methods")',
      'One or two named companies or products',
      'Three or more named alternatives, or a comparison table',
    ],
  },
  {
    id: 'n2',
    part: 'novelty',
    label: 'How it differs',
    question: 'How does the deck say it differs from those alternatives?',
    levels: [
      'No difference stated',
      'Generic claims only (better UX, cheaper, AI-powered, all-in-one)',
      'A specific difference in feature, method, price or target user',
      'A specific difference backed by evidence (test result, comparison numbers, customer feedback)',
    ],
  },
  {
    id: 'n3',
    part: 'novelty',
    label: 'Why now',
    question: 'Does the deck name why this is possible or needed now?',
    levels: [
      'No',
      'A vague trend',
      'A named trend, technology or regulation with a figure or date',
    ],
  },
  {
    id: 'm1',
    part: 'market',
    label: 'Problem evidence',
    question: 'What evidence is there that the problem is real?',
    levels: [
      'Asserted only',
      'Secondary statistics or articles',
      'Own research with a count (interviews, surveys, pilots)',
      'Own research with a count AND the pain quantified (money, time lost, willingness to pay)',
    ],
  },
  {
    id: 'm2',
    part: 'market',
    label: 'First customer group',
    question: 'How specific is the beachhead / first customer group?',
    levels: [
      'Not stated',
      'A broad group ("SMEs", "young people in Thailand")',
      'A specific group with defining traits',
      'A specific group, sized with a number, with a named way to reach it',
    ],
  },
  {
    id: 'm3',
    part: 'market',
    label: 'Market size',
    question: 'How is the market sized?',
    levels: [
      'Not sized',
      'One large number (total market only)',
      'TAM/SAM/SOM, or size plus growth rate',
      'Bottom-up sizing (units x price) or figures with named sources',
    ],
  },
  {
    id: 'm4',
    part: 'market',
    label: 'Competition and barriers',
    question: 'How does the deck handle competition and entry barriers?',
    levels: [
      'Not covered',
      'Lists competitors only',
      'Explains its position against competitors',
      'Also addresses entry barriers or how incumbents would respond',
    ],
  },
  {
    id: 'm5',
    part: 'market',
    label: 'Customers will pay',
    question: 'What evidence is there that customers will pay?',
    levels: [
      'None',
      'A price or business model only',
      'Survey willingness to pay, letters of intent, or unpaid pilots',
      'Paying customers or revenue figures',
    ],
  },
  {
    id: 'm6',
    part: 'market',
    label: 'Who pays vs who uses',
    question: 'Is it clear who pays versus who uses the product?',
    levels: [
      'Unclear',
      'Clear who pays',
      'Clear who pays, plus a sales path to that buyer',
    ],
  },
  {
    id: 's1',
    part: 'solution',
    label: 'Product stage',
    question: 'What stage is the product at?',
    levels: [
      'Idea or concept only',
      'Mock-ups or designs',
      'Working prototype or MVP shown',
      'Launched product with real users',
    ],
  },
  {
    id: 's2',
    part: 'solution',
    label: 'Traction',
    question: 'What traction does the deck show?',
    levels: [
      'None',
      'Waitlist, pilots or letters of intent',
      'Users or customers with numbers',
      'Numbers over time showing growth (dated)',
    ],
  },
  {
    id: 's3',
    part: 'solution',
    label: 'Go-to-market plan',
    question: 'How concrete is the go-to-market plan?',
    levels: [
      'None',
      'Channels listed',
      'Channels with targets, budget or timeline',
      'A channel already tested, with results (conversion, cost per customer)',
    ],
  },
  {
    id: 's4',
    part: 'solution',
    label: 'Financial plan',
    question: 'What financial plan is shown?',
    levels: [
      'None',
      'Roadmap milestones without numbers',
      'Revenue projections or unit economics',
      'Unit economics plus a funding ask with use of funds',
    ],
  },
  {
    id: 's5',
    part: 'solution',
    label: 'Risks',
    question: 'How are risks handled?',
    levels: [
      'Not mentioned',
      'Risks named',
      'Risks named with mitigations',
    ],
  },
  {
    id: 's6',
    part: 'solution',
    label: 'Protection from copying',
    question: 'What protects the solution from copying?',
    levels: [
      'Nothing stated',
      'Claims it is hard to copy',
      'Patent, trade secret, proprietary data or exclusive partnership named',
    ],
  },
  {
    id: 't1',
    part: 'team',
    label: 'Team presented',
    question: 'How is the team presented?',
    levels: [
      'No named team',
      'Names or roles only',
      'Named people with roles covering both business and technical sides',
      'As before, plus named advisors or mentors',
    ],
  },
  {
    id: 't2',
    part: 'team',
    label: 'Relevant experience',
    question: 'What relevant experience does the team show?',
    levels: [
      'None stated',
      'General background only (degrees, generic skills)',
      'Experience in this industry with years or company names',
      'Prior startup, exit, or direct first-hand experience of this exact problem',
    ],
  },
  {
    id: 't3',
    part: 'team',
    label: 'Access to customers',
    question: 'Does the team show access to its first customers?',
    levels: [
      'No',
      'Claimed only',
      'Named partners, channels or early users',
    ],
  },
  {
    id: 't4',
    part: 'team',
    label: 'Execution',
    question: 'Does the deck show the team executing?',
    levels: [
      'No',
      'Plans only',
      'Milestones already achieved, with dates',
    ],
  },
  {
    id: 't5',
    part: 'team',
    label: 'Capital and resources',
    question: 'What capital or resources does the team have?',
    levels: [
      'None stated',
      'A funding plan only',
      'Capital raised, grants won, or own investment stated',
    ],
  },
  {
    id: 'maya_insight',
    part: 'novelty',
    label: 'Missed insight',
    question: 'Does the deck state an insight about customers or the market that most people miss?',
    levels: [
      'No insight is stated; the deck only describes the product.',
      'A common observation that most people in this market already know.',
      'A specific insight about customers or the market, stated in the deck.',
      "A specific, non-obvious insight backed by the team's own observation, data or experience.",
    ],
  },
  {
    id: 'maya_upside',
    part: 'market',
    label: 'Upside',
    question: 'How large is the business the deck says it could become?',
    levels: [
      'No ambition or outcome is described.',
      'A small or local business, such as one shop, one city or one narrow niche.',
      'A large business in one market or one country.',
      'A business across several markets or countries, with a stated path to expand beyond the first market.',
    ],
  },
  {
    id: 'maya_founder_fit',
    part: 'team',
    label: 'Founder fit',
    question: 'According to the deck, why is this team suited to this particular problem?',
    levels: [
      'The deck gives no reason.',
      'General enthusiasm or general skills only.',
      'Work or study experience in this field.',
      'A founder lived this problem first-hand or has inside access to these customers.',
    ],
  },
  {
    id: 'maya_tech_leverage',
    part: 'novelty',
    label: 'What the tech makes possible',
    question: 'Does the deck explain what its technology, such as AI, data or software, does that was not possible before?',
    levels: [
      'No technology is described.',
      "Technology is named only as a label, such as 'AI-powered', without saying what it does.",
      'The deck explains what the technology does for the user.',
      'The deck explains what the technology does that existing alternatives cannot do.',
    ],
  },
  {
    id: 'maya_early_signal',
    part: 'solution',
    label: 'Early demand',
    question: 'What early sign of demand does the deck show, even a small one?',
    levels: [
      'None.',
      'Interest is claimed without numbers.',
      'A small, specific sign with numbers, such as a waitlist, early users or pilot feedback.',
      'Fast early growth, repeat use or strong user feedback, with numbers.',
    ],
  },
  {
    id: 'maya_vision',
    part: 'market',
    label: 'Long-term vision',
    question: 'Does the deck describe a long-term vision beyond the first product?',
    levels: [
      'No long-term vision is described.',
      "A vague ambition, such as 'become the market leader'.",
      'A specific long-term vision that names the next products or markets.',
    ],
  },
  {
    id: 'maya_learning',
    part: 'team',
    label: 'Learns from users',
    question: 'Does the deck show the team changing the product after learning from users?',
    levels: [
      'No.',
      'The deck says the team listens to users, without examples.',
      'The deck names at least one specific change made after user feedback or testing.',
    ],
  },
  {
    id: 'daniel_revenue_model',
    part: 'market',
    label: 'Revenue model',
    question: 'How clearly does the deck explain how the company makes money?',
    levels: [
      'The deck does not say how the company makes money.',
      'A revenue type is named, such as subscription or commission, without prices.',
      'A revenue type is named with specific prices or fees.',
      'Specific prices or fees, plus who pays them and how often.',
    ],
  },
  {
    id: 'daniel_unit_economics',
    part: 'solution',
    label: 'Unit economics',
    question: 'Does the deck give the cost or margin of serving one customer or selling one unit?',
    levels: [
      'No cost or margin figures are given.',
      'Costs are mentioned without numbers.',
      'A cost per unit, cost per customer or gross margin is given as a number.',
      'Both the cost to win a customer and the margin or lifetime value per customer are given as numbers.',
    ],
  },
  {
    id: 'daniel_projection_basis',
    part: 'solution',
    label: 'Projection assumptions',
    question: "Are the deck's revenue projections tied to stated assumptions?",
    levels: [
      'The deck has no revenue projections.',
      'Revenue projections are given without any assumptions.',
      'Revenue projections are given with some assumptions, such as customer numbers or prices.',
      'Revenue projections are built from stated customer numbers, prices and growth rates.',
    ],
  },
  {
    id: 'daniel_market_sources',
    part: 'market',
    label: 'Market size sources',
    question: "Where do the deck's market size figures come from?",
    levels: [
      'The deck has no market size figures.',
      'Market size figures are given without a source.',
      'Market size figures cite a named source, such as a report or government data.',
      'Market size figures are calculated from customer counts and prices, with named sources.',
    ],
  },
  {
    id: 'daniel_funding_use',
    part: 'solution',
    label: 'Use of funds',
    question: 'Does the deck say how much money it is raising and what the money will be spent on?',
    levels: [
      'No funding amount is stated.',
      'An amount is stated without saying how it will be spent.',
      'An amount is stated with a breakdown of how it will be spent.',
      'An amount is stated with a spending breakdown and the milestones the money will reach.',
    ],
  },
  {
    id: 'daniel_costs',
    part: 'solution',
    label: 'Costs',
    question: "Does the deck show the company's main costs or monthly spending?",
    levels: [
      'No costs are shown.',
      'Main costs are named without numbers.',
      'Main costs or monthly spending are shown with numbers.',
    ],
  },
  {
    id: 'daniel_revenue_to_date',
    part: 'solution',
    label: 'Revenue to date',
    question: 'What revenue has the company already earned, according to the deck?',
    levels: [
      'No revenue is reported.',
      'Only expected or projected revenue is reported.',
      'Revenue already earned is reported with a figure.',
      'Revenue already earned is reported for several periods.',
    ],
  },
  {
    id: 'daniel_downside',
    part: 'solution',
    label: 'Downside plan',
    question: 'Does the deck address what happens if sales are slower or costs higher than planned?',
    levels: [
      'No.',
      'Risks are mentioned in general terms.',
      'Specific financial risks are named with a plan to handle each.',
    ],
  },
  {
    id: 'priya_how_it_works',
    part: 'solution',
    label: 'How it works',
    question: 'How clearly does the deck explain how the product works technically?',
    levels: [
      'There is no technical explanation.',
      'A one-line description that does not say how it works.',
      'The main technical parts or steps are explained.',
      'The technical parts are explained with specifics, such as the method, data, model or hardware used.',
    ],
  },
  {
    id: 'priya_proof_it_works',
    part: 'solution',
    label: 'Proof it works',
    question: 'What evidence does the deck give that the technology works?',
    levels: [
      'None.',
      'A claim that it works, without results.',
      'A demo, screenshots of a working prototype, or a working version is described.',
      'Test results or performance numbers, such as accuracy, speed or measured outcomes.',
    ],
  },
  {
    id: 'priya_builders',
    part: 'team',
    label: 'Can build it',
    question: 'Does the team include people able to build the technology?',
    levels: [
      'No technical people are named.',
      'Technical roles are named without background.',
      'Named technical people with relevant degrees or work experience.',
      'Named technical people who have built similar technology before.',
    ],
  },
  {
    id: 'priya_tech_moat',
    part: 'solution',
    label: 'Tech moat',
    question: 'Is there a technical reason competitors could not easily copy the product?',
    levels: [
      'No reason is stated.',
      'A general claim that it is hard to copy.',
      'A specific technical advantage, such as proprietary data, a unique method or a hardware design.',
      'A protected technical advantage, such as a filed patent or an exclusive data or technology licence.',
    ],
  },
  {
    id: 'priya_hard_problem',
    part: 'solution',
    label: 'Hardest problem',
    question: 'Does the deck name the hardest technical problem still to solve?',
    levels: [
      'No.',
      'Technical challenges are mentioned in general terms.',
      'A specific technical challenge is named with a plan or timeline to solve it.',
    ],
  },
  {
    id: 'priya_dependencies',
    part: 'solution',
    label: 'Dependencies',
    question: 'Does the deck say what the product depends on, such as other platforms, data sources, regulators or suppliers?',
    levels: [
      'No dependencies are mentioned.',
      'Dependencies are named.',
      'Dependencies are named with how the team will manage them.',
    ],
  },
  {
    id: 'priya_roadmap',
    part: 'solution',
    label: 'Tech roadmap',
    question: 'Does the deck show a technical roadmap?',
    levels: [
      'No.',
      'Future features are listed without dates or stages.',
      'Technical milestones are given with dates or stages.',
    ],
  },
  {
    id: 'elena_one_liner',
    part: 'solution',
    label: 'Clear first slides',
    question: 'Can a reader tell what the company does from its first slides?',
    levels: [
      "No; the company's purpose is unclear.",
      'Only after reading most of the deck.',
      'Yes, from a clear one-sentence description in the first slides.',
    ],
  },
  {
    id: 'elena_customer_story',
    part: 'market',
    label: 'Customer story',
    question: 'Does the deck describe a specific customer and how they experience the problem?',
    levels: [
      'No customer is described.',
      'A general customer group only.',
      'A specific type of customer and the situation they face.',
      'A realistic story of one customer: their situation, their pain, and what changes with the product.',
    ],
  },
  {
    id: 'elena_flow',
    part: 'solution',
    label: 'Story order',
    question: 'Do the slides follow a clear order from problem to solution to proof to plan?',
    levels: [
      'The slides jump between topics with no clear order.',
      'There is some order, but key parts are missing or out of place.',
      'The slides follow a clear order from problem to solution to proof to plan.',
    ],
  },
  {
    id: 'elena_product_shown',
    part: 'solution',
    label: 'Product shown',
    question: 'Does the deck show what using the product looks like?',
    levels: [
      'No.',
      'The product is described in words only.',
      'Screenshots, mock-ups or photos of the product are included.',
      'Screenshots or photos walk through how a user uses the product, step by step.',
    ],
  },
  {
    id: 'elena_user_benefit',
    part: 'market',
    label: 'User benefit',
    question: "Does the deck state the main benefit for the user in the user's own terms, such as time or money saved?",
    levels: [
      'No benefit is stated.',
      'Benefits are listed only as product features.',
      'A user benefit is stated in plain terms.',
      'A user benefit is stated with a number, such as hours or money saved.',
    ],
  },
  {
    id: 'elena_focus',
    part: 'solution',
    label: 'Slide focus',
    question: 'How focused are the slides?',
    levels: [
      'Slides are crowded with text and many unrelated points.',
      'Some slides are crowded or off-topic.',
      'Each slide makes one clear point.',
    ],
  },
  {
    id: 'elena_next_steps',
    part: 'team',
    label: 'Next steps',
    question: 'Does the deck lay out the next steps in a sensible order?',
    levels: [
      'No next steps are given.',
      'Next steps are listed without order or dates.',
      'Next steps are given in order with dates.',
    ],
  },
  {
    id: 'marcus_first_users',
    part: 'market',
    label: 'First users',
    question: 'Does the deck name who the first users will be and how many there are?',
    levels: [
      'No.',
      'A broad group without numbers.',
      'A specific group with a number.',
      'A specific group with a number, plus named first users or partners.',
    ],
  },
  {
    id: 'marcus_channel',
    part: 'solution',
    label: 'Repeatable channel',
    question: 'Does the deck describe a way to win customers that can be repeated at scale?',
    levels: [
      'No way to win customers is described.',
      'Only one-off methods, such as events or personal networks.',
      'A repeatable channel, such as online ads, partners or a sales team.',
      'A repeatable channel that has already brought in customers, with numbers.',
    ],
  },
  {
    id: 'marcus_will_pay',
    part: 'market',
    label: 'Will pay the price',
    question: 'Does the deck show that target customers will pay the stated price?',
    levels: [
      'No price or payment evidence is given.',
      'A price is stated without evidence that customers accept it.',
      'Survey answers, pre-orders or letters of intent at a stated price.',
      'Customers already paying the stated price.',
    ],
  },
  {
    id: 'marcus_partners',
    part: 'solution',
    label: 'Reach partners',
    question: 'Does the deck name partners that help it reach customers?',
    levels: [
      'No partners are mentioned.',
      'Partners are mentioned without names.',
      'Partners are named.',
      'Partners are named, with signed agreements or results.',
    ],
  },
  {
    id: 'marcus_adoption_barriers',
    part: 'market',
    label: 'Adoption barriers',
    question: 'Does the deck address what could stop customers from adopting the product, such as switching costs, habits or trust?',
    levels: [
      'No.',
      'Barriers are mentioned in general terms.',
      'Specific barriers are named with how the startup will overcome them.',
    ],
  },
  {
    id: 'marcus_expansion',
    part: 'market',
    label: 'Expansion path',
    question: 'Does the deck explain how it will grow from its first market to more customers or markets?',
    levels: [
      'No.',
      'It says it will expand, without saying how.',
      'It names the next markets or customer groups.',
      'It names the next markets with the order, timing or channel to enter them.',
    ],
  },
  {
    id: 'marcus_repeat_use',
    part: 'solution',
    label: 'Repeat use',
    question: 'Does the deck show customers keep using or buying the product?',
    levels: [
      'No.',
      'It claims customers are happy, without numbers.',
      'It gives repeat-purchase, retention or usage numbers.',
    ],
  },
  {
    id: 'nora_activation',
    part: 'solution',
    label: 'Activation',
    question: 'Does the deck describe how a new user starts using the product and first gets value from it?',
    levels: [
      'No.',
      'Sign-up or onboarding is mentioned without detail.',
      'The first steps a new user takes, and the first value they get, are described.',
    ],
  },
  {
    id: 'nora_usage',
    part: 'solution',
    label: 'Active use',
    question: 'Does the deck report how actively people use the product?',
    levels: [
      'No usage figures are given.',
      'Only sign-ups or downloads are given.',
      'Active users or how often they use the product, with numbers.',
      'Active usage numbers over time, such as weekly or monthly active users across several months.',
    ],
  },
  {
    id: 'nora_retention',
    part: 'solution',
    label: 'Retention',
    question: 'Does the deck show users coming back after their first use?',
    levels: [
      'No.',
      'Loyalty is claimed without numbers.',
      'Retention or repeat-use figures are given.',
    ],
  },
  {
    id: 'nora_growth_loop',
    part: 'solution',
    label: 'Growth loop',
    question: 'Does the product bring in new users through its own use, such as referrals, sharing or network effects?',
    levels: [
      'No.',
      'Referrals or virality are mentioned without explaining how they happen.',
      'A specific way that users bring in other users is described.',
      'A specific way that users bring in other users is described, with numbers showing it works.',
    ],
  },
  {
    id: 'nora_self_serve',
    part: 'solution',
    label: 'Self-serve',
    question: 'Can customers try and buy the product on their own, without a salesperson?',
    levels: [
      'No, or the deck does not say.',
      'Partly, such as a free trial followed by a sales call.',
      'Yes, users can sign up, try and pay on their own.',
    ],
  },
  {
    id: 'nora_experiments',
    part: 'solution',
    label: 'Data-driven changes',
    question: 'Does the deck show product changes based on user data or experiments?',
    levels: [
      'No.',
      'It says it will test with users.',
      'It names experiments or user tests already run.',
      'It names experiments already run whose results changed the product.',
    ],
  },
  {
    id: 'isaac_buyer',
    part: 'market',
    label: 'Who decides to buy',
    question: 'Does the deck identify who decides to buy the product?',
    levels: [
      'No.',
      "Only the type of customer organisation, such as 'hospitals'.",
      "The buying role, such as 'operations manager'.",
      'The buying role and who approves the budget.',
    ],
  },
  {
    id: 'isaac_sales_steps',
    part: 'solution',
    label: 'Sales steps',
    question: 'Does the deck describe the steps to close a sale?',
    levels: [
      'No.',
      'Sales are mentioned without steps.',
      'Sales steps are named, such as demo, pilot and contract.',
      'Sales steps are named with the expected time or conversion at each step.',
    ],
  },
  {
    id: 'isaac_pilots',
    part: 'solution',
    label: 'Pilots',
    question: 'What pilots or trials with business customers does the deck report?',
    levels: [
      'None.',
      'Pilots are planned or under discussion.',
      'Pilots running or completed with named organisations.',
      'Pilots that turned into paying contracts.',
    ],
  },
  {
    id: 'isaac_pipeline',
    part: 'solution',
    label: 'Pipeline',
    question: 'Does the deck show a list or count of potential customers in discussion?',
    levels: [
      'No.',
      'Interest is claimed without names or numbers.',
      'A number or list of potential customers in discussion.',
      'Named potential customers, with the stage of each deal or its expected value.',
    ],
  },
  {
    id: 'isaac_sales_cycle',
    part: 'solution',
    label: 'Sales cycle',
    question: 'Does the deck state how long it takes to close a customer?',
    levels: [
      'No.',
      'The sales cycle is mentioned without a time.',
      'A time is stated, such as weeks or months to close.',
    ],
  },
  {
    id: 'isaac_contract_value',
    part: 'market',
    label: 'Contract value',
    question: 'Does the deck state the value of a typical customer contract?',
    levels: [
      'No.',
      'Only a price list.',
      'An average or typical contract value.',
    ],
  },
  {
    id: 'isaac_revenue_timing',
    part: 'solution',
    label: 'Revenue timing',
    question: 'Does the deck say when revenue will start or grow, with dates?',
    levels: [
      'No.',
      'Revenue is expected, without dates.',
      'Revenue milestones are given with dates.',
    ],
  },
  {
    id: 'sofia_impact_goal',
    part: 'market',
    label: 'Impact goal',
    question: 'Does the deck state a social or environmental outcome the startup aims to improve?',
    levels: [
      'No.',
      "A general good cause, such as 'helping the planet'.",
      'A specific outcome for a named group, such as patients, students or farmers.',
    ],
  },
  {
    id: 'sofia_impact_measure',
    part: 'solution',
    label: 'Impact measure',
    question: 'Does the deck say how its impact will be measured?',
    levels: [
      'No.',
      'Impact is described without a measure.',
      'A named measure, such as tonnes of CO2 saved, students reached or patients treated.',
      'A named measure with current or target numbers.',
    ],
  },
  {
    id: 'sofia_urgency',
    part: 'market',
    label: 'Urgency',
    question: 'Does the deck show why the problem is urgent for the people affected?',
    levels: [
      'No.',
      'It says the problem matters, without evidence.',
      'It gives evidence of harm or cost to the people affected, such as statistics or stories.',
    ],
  },
  {
    id: 'sofia_involvement',
    part: 'market',
    label: 'People involved',
    question: 'Does the deck show the people it aims to help were involved, such as being interviewed or testing the product?',
    levels: [
      'No.',
      'Talking to them is mentioned without numbers.',
      'Interviews, tests or work with them are reported with numbers.',
    ],
  },
  {
    id: 'sofia_trust',
    part: 'solution',
    label: 'Trust and safety',
    question: 'Does the deck address trust, safety, privacy or fairness for the people affected?',
    levels: [
      'No.',
      'These are mentioned in general terms.',
      'Specific safeguards are described.',
    ],
  },
  {
    id: 'sofia_stakeholders',
    part: 'market',
    label: 'Stakeholders',
    question: 'Does the deck name stakeholders beyond customers, such as governments, NGOs or communities, and their role?',
    levels: [
      'No.',
      'Stakeholders are named without a role.',
      'Stakeholders are named with their role or support.',
    ],
  },
  {
    id: 'sofia_lasting',
    part: 'solution',
    label: 'Lasting impact',
    question: 'Does the deck show the impact can last, such as through revenue or partners that keep it going?',
    levels: [
      'No.',
      'It says the impact is sustainable, without explaining how.',
      'It explains how revenue or partners keep the impact going.',
    ],
  },
  {
    id: 'omar_progress',
    part: 'team',
    label: 'Dated progress',
    question: 'Does the deck show what the team has achieved, with dates?',
    levels: [
      'No achievements are shown.',
      'Achievements are listed without dates.',
      'Achievements are given with dates.',
      'Several dated achievements show steady progress over several months.',
    ],
  },
  {
    id: 'omar_domain_depth',
    part: 'team',
    label: 'Industry depth',
    question: 'Does the deck show the team knows the industry it is entering in depth?',
    levels: [
      'No.',
      'Only general statements about the industry.',
      'Specific industry details, such as how buyers decide, the rules that apply, or real costs.',
    ],
  },
  {
    id: 'omar_commitment',
    part: 'team',
    label: 'Commitment',
    question: 'Does the deck show the founders are committed, such as working full-time or putting in their own money?',
    levels: [
      'No.',
      'Commitment is stated without evidence.',
      'Founders working full-time, their own money invested, or another concrete commitment is stated.',
    ],
  },
  {
    id: 'omar_setback',
    part: 'team',
    label: 'Setbacks handled',
    question: 'Does the deck show the team dealing with a setback or changing course after learning something?',
    levels: [
      'No.',
      'Challenges are mentioned without saying how they were handled.',
      'A specific setback or change of direction, and what the team did about it.',
    ],
  },
  {
    id: 'omar_milestones',
    part: 'team',
    label: 'Next milestones',
    question: 'Does the deck name the next milestones?',
    levels: [
      'No.',
      'Milestones are named without dates.',
      'Specific milestones are given with dates.',
      'Specific milestones are given with dates and the resources each one needs.',
    ],
  },
  {
    id: 'omar_hiring',
    part: 'team',
    label: 'Roles to hire',
    question: 'Does the deck say which key roles the team still needs to hire?',
    levels: [
      'No.',
      'It says it will hire, without naming roles.',
      'It names the roles needed.',
      'It names the roles needed with a plan or timeline to hire them.',
    ],
  },
  {
    id: 'lina_kpi',
    part: 'solution',
    label: 'Key metric',
    question: 'Does the deck name the key number it uses to track progress?',
    levels: [
      'No.',
      'Growth or success is mentioned without naming a measure.',
      'A key measure is named, such as monthly revenue or active users.',
      'A key measure is named with its current value and a target.',
    ],
  },
  {
    id: 'lina_denominators',
    part: 'solution',
    label: 'Denominators',
    question: "Are the deck's percentages and rates shown with the total they are out of, such as '30 of 100 users'?",
    levels: [
      'The deck shows no percentages or rates.',
      'Percentages or rates are shown without the total they are out of.',
      'Percentages or rates are shown with the total they are out of.',
    ],
  },
  {
    id: 'lina_time_periods',
    part: 'solution',
    label: 'Time periods',
    question: "Are the deck's numbers about the business tied to a time period, such as 'per month' or 'since March'?",
    levels: [
      'The deck has no numbers about the business.',
      'Numbers are given without a time period.',
      'Numbers are given with a time period.',
      'Numbers are compared across several time periods.',
    ],
  },
  {
    id: 'lina_experiment',
    part: 'solution',
    label: 'Measured test',
    question: 'Does the deck report a test or experiment with a measured result?',
    levels: [
      'No.',
      'A test is mentioned without results.',
      'A test is reported with a measured result.',
      'A test is reported with a measured result compared against a baseline or control group.',
    ],
  },
  {
    id: 'lina_real_use',
    part: 'solution',
    label: 'Real use, not reach',
    question: "Are the deck's numbers about real use or revenue, rather than reach?",
    levels: [
      'The deck has no numbers about the business.',
      'Only reach numbers, such as views, followers or downloads.',
      'Some usage or revenue numbers.',
      'Mainly usage, retention or revenue numbers.',
    ],
  },
  {
    id: 'lina_sources',
    part: 'market',
    label: 'Number sources',
    question: 'Does the deck say where its numbers come from?',
    levels: [
      'No sources or methods are given.',
      'Some numbers have a source.',
      'Most numbers have a source or method, such as a survey with its sample size.',
    ],
  },
  {
    id: 'lina_research_sample',
    part: 'market',
    label: 'Research sample',
    question: 'If the deck reports customer research, does it say how many people took part and who they were?',
    levels: [
      'No customer research is reported.',
      'Research is mentioned without the number of people.',
      'The number of people is given.',
      'The number of people and who they were are both given.',
    ],
  },
]

export type PanelJudge = {
  /** The judge this profile belongs to: a default judge (migration 42) or "custom:<id>". */
  judgeId: string
  /** First name, used in the writer's prompt. */
  key: string
  lens: string
  /** One line from the judge's profile, used in the writer's prompt. */
  profile: string
  /** Weights for the 20 shared questions: 9 critical, 3 important, 1 minor. Questions left out count 0. */
  sharedWeights: Readonly<Record<string, number>>
  /** The judge's own questions, counted equally. */
  ownQuestionIds: readonly string[]
}

export const PANEL_JUDGES: readonly PanelJudge[] = [
  {
    judgeId: 'J101',
    key: 'Maya',
    lens: 'Vision',
    profile: 'early-stage vision investor: insight, upside and founder-market fit matter more than early traction',
    sharedWeights: { n1: 3, n2: 3, n3: 9, m1: 9, m2: 3, m3: 9, m4: 3, m5: 1, m6: 3, s1: 3, s2: 1, s3: 3, s4: 1, s5: 1, s6: 9, t1: 9, t2: 9, t3: 3, t4: 9, t5: 1 },
    ownQuestionIds: ['maya_insight', 'maya_upside', 'maya_founder_fit', 'maya_tech_leverage', 'maya_early_signal', 'maya_vision', 'maya_learning'],
  },
  {
    judgeId: 'J102',
    key: 'Daniel',
    lens: 'Finance',
    profile: 'financial risk reviewer: how the company makes money, unit economics, financial logic, sourced numbers',
    sharedWeights: { n1: 1, n2: 1, n3: 3, m1: 3, m3: 3, m4: 1, m5: 9, m6: 9, s1: 3, s2: 9, s3: 9, s4: 3, s5: 9, s6: 3, t1: 1, t2: 1, t3: 9, t4: 3, t5: 3 },
    ownQuestionIds: ['daniel_revenue_model', 'daniel_unit_economics', 'daniel_projection_basis', 'daniel_market_sources', 'daniel_funding_use', 'daniel_costs', 'daniel_revenue_to_date', 'daniel_downside'],
  },
  {
    judgeId: 'J103',
    key: 'Priya',
    lens: 'Technology',
    profile: 'technical diligence partner: is the technology plausible, defensible and buildable by this team',
    sharedWeights: { n1: 9, n2: 9, m1: 3, m2: 1, m4: 9, m5: 3, m6: 1, s1: 9, s2: 3, s3: 9, s5: 3, s6: 9, t1: 3, t2: 3, t3: 1, t4: 3 },
    ownQuestionIds: ['priya_how_it_works', 'priya_proof_it_works', 'priya_builders', 'priya_tech_moat', 'priya_hard_problem', 'priya_dependencies', 'priya_roadmap'],
  },
  {
    judgeId: 'J104',
    key: 'Elena',
    lens: 'Story',
    profile: 'design and story operator: clear pain, sharp narrative, a usable product, a credible sequence',
    sharedWeights: { n1: 1, n2: 1, n3: 3, m1: 9, m2: 9, m3: 3, m4: 1, m5: 3, m6: 3, s1: 3, s2: 9, s3: 9, s4: 1, s5: 3, s6: 1, t1: 3, t2: 3, t3: 9, t4: 3, t5: 1 },
    ownQuestionIds: ['elena_one_liner', 'elena_customer_story', 'elena_flow', 'elena_product_shown', 'elena_user_benefit', 'elena_focus', 'elena_next_steps'],
  },
  {
    judgeId: 'J105',
    key: 'Marcus',
    lens: 'Market',
    profile: 'market adoption reviewer: specific users, repeatable channels, willingness to pay, path to scale',
    sharedWeights: { n1: 1, n2: 1, n3: 9, m1: 9, m2: 3, m3: 9, m4: 1, m5: 9, m6: 3, s1: 1, s2: 9, s3: 9, s4: 3, s5: 3, s6: 1, t1: 1, t2: 1, t3: 9, t4: 3, t5: 3 },
    ownQuestionIds: ['marcus_first_users', 'marcus_channel', 'marcus_will_pay', 'marcus_partners', 'marcus_adoption_barriers', 'marcus_expansion', 'marcus_repeat_use'],
  },
  {
    judgeId: 'J106',
    key: 'Nora',
    lens: 'Product growth',
    profile: 'product-led growth reviewer: product value, proof of usage, activation and growth loops',
    sharedWeights: { n1: 1, n2: 1, m1: 9, m2: 3, m4: 1, m5: 3, m6: 3, s1: 3, s2: 9, s3: 9, s4: 1, s5: 1, s6: 1, t1: 1, t2: 1, t3: 3, t4: 1, t5: 1 },
    ownQuestionIds: ['nora_activation', 'nora_usage', 'nora_retention', 'nora_growth_loop', 'nora_self_serve', 'nora_experiments'],
  },
  {
    judgeId: 'J107',
    key: 'Isaac',
    lens: 'Enterprise sales',
    profile: 'enterprise sales operator: who buys, the sales process, pilots that convert, revenue timing',
    sharedWeights: { n1: 1, n2: 1, n3: 3, m1: 9, m2: 3, m3: 3, m4: 1, m5: 9, m6: 9, s1: 3, s2: 9, s3: 9, s4: 3, s5: 3, s6: 1, t1: 3, t2: 3, t3: 9, t4: 3, t5: 3 },
    ownQuestionIds: ['isaac_buyer', 'isaac_sales_steps', 'isaac_pilots', 'isaac_pipeline', 'isaac_sales_cycle', 'isaac_contract_value', 'isaac_revenue_timing'],
  },
  {
    judgeId: 'J108',
    key: 'Sofia',
    lens: 'Impact',
    profile: 'impact and mission reviewer: meaningful outcomes, urgency, measurable impact, trust',
    sharedWeights: { n1: 1, n2: 1, n3: 1, m1: 9, m2: 9, m3: 1, m4: 1, m5: 1, m6: 3, s1: 9, s2: 9, s3: 9, s4: 1, s5: 9, s6: 1, t1: 3, t2: 3, t3: 3, t4: 3, t5: 1 },
    ownQuestionIds: ['sofia_impact_goal', 'sofia_impact_measure', 'sofia_urgency', 'sofia_involvement', 'sofia_trust', 'sofia_stakeholders', 'sofia_lasting'],
  },
  {
    judgeId: 'J109',
    key: 'Omar',
    lens: 'Founders',
    profile: 'founder resilience reviewer: speed, learning, domain insight, resilience, next milestones',
    sharedWeights: { n1: 1, n2: 1, m1: 3, m2: 3, m4: 1, m5: 9, m6: 3, s1: 3, s2: 9, s3: 3, s4: 3, s5: 3, s6: 1, t1: 9, t2: 9, t3: 3, t4: 9, t5: 3 },
    ownQuestionIds: ['omar_progress', 'omar_domain_depth', 'omar_commitment', 'omar_setback', 'omar_milestones', 'omar_hiring'],
  },
  {
    judgeId: 'J110',
    key: 'Lina',
    lens: 'Metrics',
    profile: 'data and metrics reviewer: specific numbers, denominators, time windows, honest measurement',
    sharedWeights: { n1: 3, n2: 3, n3: 3, m1: 3, m2: 1, m3: 3, m4: 3, m5: 9, m6: 9, s1: 3, s2: 9, s3: 9, s4: 3, s5: 9, s6: 3, t1: 1, t2: 1, t3: 9, t4: 3, t5: 3 },
    ownQuestionIds: ['lina_kpi', 'lina_denominators', 'lina_time_periods', 'lina_experiment', 'lina_real_use', 'lina_sources', 'lina_research_sample'],
  },
]
