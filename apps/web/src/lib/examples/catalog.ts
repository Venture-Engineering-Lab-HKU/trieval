export type ExampleSlot = 'a5' | 'a8'

export type ExampleSource = {
  cohortId: string
  slot: ExampleSlot
  fileId: string
  filename: string
  sizeBytes: number
}

export type ExampleGroupStatus = 'complete' | 'partial' | 'ambiguous'

export type ExampleGroup = {
  id: string
  cohortId: string
  cohortLabel: string
  teamNumber: string | null
  displayName: string
  sources: Record<ExampleSlot, ExampleSource[]>
  status: ExampleGroupStatus
}

export type ExampleStarter = {
  id: string
  name: string
  description: string
  fileUrl: string
}

export const EXAMPLE_COHORTS = [
  { id: 'C1', label: 'Cohort 1 · 2021 Katalyst' },
  { id: 'C2', label: 'Cohort 2 · 2022 AIS' },
  { id: 'C3', label: 'Cohort 3 · 2022 Katalyst' },
  { id: 'C4', label: 'Cohort 4 · 2023 Katalyst' },
] as const

export const EXAMPLE_STARTERS: ExampleStarter[] = [
  {
    id: 'starter-example-pitch',
    name: 'Example pitch deck',
    description: 'A sample pitch deck to get started quickly',
    fileUrl: '/examples/example-pitch-1.pdf',
  },
  {
    id: 'starter-abraham-grace',
    name: 'Abraham Grace Agency',
    description: 'Agency pitch deck example',
    fileUrl: '/examples/abraham-grace-agency.pdf',
  },
  {
    id: 'starter-blossomtech',
    name: 'BlossomTech',
    description: 'Tech startup pitch deck example',
    fileUrl: '/examples/blossomtech.pdf',
  },
]

// Generated from the Drive folder supplied for the examples library. Keep PDFs remote; this file is metadata only.
// Source folder: https://drive.google.com/drive/folders/1XQRL8jSO4HsaI4Zu4n8QQth7OA-k6zya
export const EXAMPLE_SOURCES: ExampleSource[] = [
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1cfzQ0uzhqqC8EO9oXE-urer1Uosb2Gho",
    "filename": "C1_003_Davoy Tech_A5.pdf",
    "sizeBytes": 531279
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1uxnXaNbRuGvBr_6uw16czSMFFWstlugO",
    "filename": "C1_003_Davoy Tech_A8.pdf",
    "sizeBytes": 832294
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1JwDsoJSYiZc-XOzYM2NypbLjOnEfCup_",
    "filename": "C1_004_DC Globe_A8.pdf",
    "sizeBytes": 4080877
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1W_wPVXM39HE0z6cFg9Jq1uiLgYfeY331",
    "filename": "C1_004_DC Globe-FYNSPACE_A5.pdf",
    "sizeBytes": 13780458
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "15xY_4YLZLXW-NI0LSblYdH5ACSwGju_x",
    "filename": "C1_005_DeepInvest_A5.pdf",
    "sizeBytes": 4903160
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "10ODtZZelPEFN9QjC5gEnZcOhOyYaK1iw",
    "filename": "C1_005_DeepInvest_A8.pdf",
    "sizeBytes": 4902206
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1i-bzrwCmuYVRG9U3GhS_I4Ak147YMGfC",
    "filename": "C1_006_Design XP_A5.pdf",
    "sizeBytes": 1539533
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1gsih2NXM4NxX8FDJ3QI_2KFQ8jYZf-19",
    "filename": "C1_006_Design XP_A8.pdf",
    "sizeBytes": 1443443
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1CHo-g693z-UYiXFumU6lne-8MuPo3n55",
    "filename": "C1_008_EDSY_A5.pdf",
    "sizeBytes": 2096605
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "19nklXN7lcyXLg-s-zjFCI9RoXZgLcDhJ",
    "filename": "C1_008_Edsy_A8.pdf",
    "sizeBytes": 1913576
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1uE6aMSYeOPK2SH7hW7umjiX8z-Jd2Ik6",
    "filename": "C1_009_Envichain_A5.pdf",
    "sizeBytes": 6836353
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "198gYAUTuoMDvqk7ST8JwgJbQWzZPQ4rf",
    "filename": "C1_009_Envichain_A8.pdf",
    "sizeBytes": 11217945
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1G4QSMuC0P0aT3Xk8YOIgXGeXMMpo7tk8",
    "filename": "C1_011_Goconnext_A5.pdf",
    "sizeBytes": 10594770
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1nUFNH9rtCIQDwNnt4GuVzzneEEYq3JnM",
    "filename": "C1_011_Goconnext_A8.pdf",
    "sizeBytes": 15061475
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1Cq9gW2irIP2ej3VZummutTLspwV3IjvS",
    "filename": "C1_012_GSF Robotics & AI_A5.pdf",
    "sizeBytes": 3519153
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1e8S5vfNgJMiEfCX-C2ZU8VqkfxlfxO0n",
    "filename": "C1_012_GSF Robotics & AI_A8.pdf",
    "sizeBytes": 2303954
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1LpL_P6CqfrzY4fy9QJ62KLbK6vi8WYmP",
    "filename": "C1_013_Hangles_A5.pdf",
    "sizeBytes": 17637535
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1CpqPzjF4reGdHCBGukkLklTO5KsVJ3IS",
    "filename": "C1_013_Hangles_A8.pdf",
    "sizeBytes": 10155130
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1aNUZPs_ln0etb-RQdyng8U5oqiqIrMNH",
    "filename": "C1_015_HIGHSKILL_A5.pdf",
    "sizeBytes": 967400
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1Ca-IGW5FmbgG6BKD4Nogj6mV6JB1TICb",
    "filename": "C1_015_HIGHSKILL_A8.pdf",
    "sizeBytes": 1162803
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1rfIPToFn4G7bhCCaYiARG5VOSQWooikq",
    "filename": "C1_017_JaitaladCoLtd_A5.pdf",
    "sizeBytes": 1686838
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1R18sRxNThAKrfWQqixsjTF8RnXMsAyBa",
    "filename": "C1_017_JaitaladCoLtd_A8.pdf",
    "sizeBytes": 5689273
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1RLzbzdfmYzt9onvcer3lgUIqnOsccpls",
    "filename": "C1_018_Kaspy_A5.pdf",
    "sizeBytes": 10087900
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "10v_KiGo99HHixgWf5cwOfYJSlhUQtuKc",
    "filename": "C1_018_Kaspy_A8.pdf",
    "sizeBytes": 17064349
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1OtMeJ4D0__I4r1hQN0JE3zTb96wBOuI1",
    "filename": "C1_019_Keenary_A5.pdf",
    "sizeBytes": 773006
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1NGWBbwSrZM6M1zsKTjjRHpjFiSwh2uSW",
    "filename": "C1_019_Keenary_A8.pdf",
    "sizeBytes": 839444
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1lXqcZBnEyMUuRUREeUpaI-q0wkVinXdv",
    "filename": "C1_021_Lenkila_A5.pdf",
    "sizeBytes": 12057063
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1Ny8YBN1cjdsHCuPsDFyNWaIlfAPP-nhY",
    "filename": "C1_021_Lenkila_A8.pdf",
    "sizeBytes": 16288979
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1QByahAZ-QoZRPWZTU9cX1FXb-UxSdoTT",
    "filename": "C1_023_LUMOS_A5.pdf",
    "sizeBytes": 249567
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1Wwd2ccyle9wU9QXk0172jD0JF1OfOWNL",
    "filename": "C1_023_LUMOS_A8.pdf",
    "sizeBytes": 448290
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1fmLSiNL4QR5XC8Usx3lD9pxmfbsLT-XO",
    "filename": "C1_024_Mammon_A5.pdf",
    "sizeBytes": 3518703
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1C8tTHeLzoE7TtODyjZoK_aUkS0w-oGB3",
    "filename": "C1_024_Mammon_A8.pdf",
    "sizeBytes": 1465938
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1vvzdHwyuFna2daLUDV9cdEmvZdOu2bsk",
    "filename": "C1_025_MarvelousStudio_A5.pdf",
    "sizeBytes": 5967828
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1jxTKLF-Ug_n8lFDvU4HQM6d1NwtNdYdJ",
    "filename": "C1_025_MarvelousStudio_A8.pdf",
    "sizeBytes": 5179740
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1TWEFImY4BaifFD4mhB6ZF7_j15mHlFdD",
    "filename": "C1_027_Myclass.me_A5.pdf",
    "sizeBytes": 1766168
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1WSb-AB86EyvN6ySdmyS6NLW6GzGAmUPb",
    "filename": "C1_027_Myclass.me_A8.pdf",
    "sizeBytes": 225231
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1ToxyKGrmMmGYFe_oBIyy1sLx0Suts5l8",
    "filename": "C1_028_Nabsolute_A5.pdf",
    "sizeBytes": 1184689
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1XxRy8fO7Te_rGffIVq6gzi7XcoEOZPDN",
    "filename": "C1_028_Nabsolute_A8.pdf",
    "sizeBytes": 1493777
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1UdemJwxis9nFTvkayYmtbbs0L_QVgJlw",
    "filename": "C1_029_Painted mind_A5.pdf",
    "sizeBytes": 5349799
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1VNloY0hdDXxZKq5t4b4E_J9S728WgDHh",
    "filename": "C1_029_painted mind_A8.pdf",
    "sizeBytes": 6343357
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1FALpuuTWHKpnK7j5jp1yZNdmc9xXQKBr",
    "filename": "C1_033_PlanIT_A5.pdf",
    "sizeBytes": 1593024
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1uTWo9XaTioiJRi_MNCvIxCkQWtFqCIHH",
    "filename": "C1_033_PlanIT_A8.pdf",
    "sizeBytes": 2282441
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1Kitzq0WAmrXAivReYkMfcKnAXbCi2MF5",
    "filename": "C1_034_PRIMO_A5.pdf",
    "sizeBytes": 1461701
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1UBIEJ4zL6ItB8fw4ijWJqm1kLxA-qUJ4",
    "filename": "C1_034_PRIMO_A8.pdf",
    "sizeBytes": 1530460
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1RhMmncQFtG9bAASqH3WGeUu9phR95jga",
    "filename": "C1_035_Puka _A8.pdf",
    "sizeBytes": 13691017
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1I33_b8SzwXXegc5o_Dhg1GLQ1kAnnHWg",
    "filename": "C1_035_Puka_A5.pdf",
    "sizeBytes": 17222719
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1orB6Ka8PgdCENoyjIWWsT4J_0wCZu93z",
    "filename": "C1_036_Q-Chang_A5.pdf",
    "sizeBytes": 740647
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1YbLlC42evxVHJj0qzD_d24hZeggRdmbt",
    "filename": "C1_036_Q-Chang_A8.pdf",
    "sizeBytes": 1101914
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1wXgLUJdoPt8BX4KxWmmIXIom2bvKZqSg",
    "filename": "C1_039_SnapPink_A5.pdf",
    "sizeBytes": 1766705
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1PO61BfJv3V3fR88R8IezifnQFF-ML6nb",
    "filename": "C1_039_SnapPink_A8.pdf",
    "sizeBytes": 263336
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1aFprM1b6mBqIFuvH4hpW6MAbN0DCAbO6",
    "filename": "C1_040_STUDATA_A5.pdf",
    "sizeBytes": 1314782
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1JnVBmdfELc7saFPEw9xT1QOwn40P9Zkj",
    "filename": "C1_040_STUDATA_A8.pdf",
    "sizeBytes": 870933
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1q3jz60CXa3uzRl0Tr5uRcIy1yR-6wqZS",
    "filename": "C1_041_Studie_A5.pdf",
    "sizeBytes": 216849
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1PMv2pkeXu-MKTH_JNXGZ-4GlcXp1uQkr",
    "filename": "C1_041_Studie_A8.pdf",
    "sizeBytes": 31631900
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1kL5aw0jjZifPF5o-B6sIa7N1WpvcIbqG",
    "filename": "C1_042_TheOmelet_A5.pdf",
    "sizeBytes": 15028247
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1vealnKWOcycrIir_HNiubbW40nVVZSev",
    "filename": "C1_042_TheOmelet_A8.pdf",
    "sizeBytes": 13146470
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1lvj9j8RlQCPnorTKF2aZjscx4HfJeXZx",
    "filename": "C1_043_THE WISE EDUCATION_A5.pdf",
    "sizeBytes": 15478020
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1_G0EKZjPcg-RQbDULUATvoUFquUUoMzD",
    "filename": "C1_043_The WISE Education_A8.pdf",
    "sizeBytes": 32941475
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1x3rhmCItN0aNYaADRPT3u8MMP_6cmN6Y",
    "filename": "C1_044_TISTEK_A5.pdf",
    "sizeBytes": 2231667
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "16q_1pEVjyFNAopvS1pkPXzoga1pZpnoq",
    "filename": "C1_044_TISTEK_A8.pdf",
    "sizeBytes": 11178487
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "17h0jF7TnVg3txGxmMk1VBLwugfPbz2qz",
    "filename": "C1_046_WangDataMarket_A5.pdf",
    "sizeBytes": 18838568
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "14ib4BDLMhhJD19vNK7J0dkr5iEOvWihB",
    "filename": "C1_046_WangDataMarket_A8.pdf",
    "sizeBytes": 18408310
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1L17HNjld35M4r-l68uZ9aTEOzHTaK1ad",
    "filename": "C1_048_Wellfine Tech_A5.pdf",
    "sizeBytes": 3178128
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1ZNpGz8ygb8ZSUc-zK-wbdUlQQ9J9CaWd",
    "filename": "C1_048_Wellfine Tech_A8.pdf",
    "sizeBytes": 3733422
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1Mu20SVRBi3SgbUZB05dzWCUmdFzn0rdT",
    "filename": "C1_049_Whaleness Application_A5.pdf",
    "sizeBytes": 1533199
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1E3X1zkZZFAp1Nhu53LySgC1Y2ECp9HVo",
    "filename": "C1_049_Whaleness Application_A8.pdf",
    "sizeBytes": 1747810
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1UXpAnRNtQwMdM28MfNRob4VE-MSCSto1",
    "filename": "C1_050_Yhudee_A5.pdf",
    "sizeBytes": 2698194
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "18kTT6WwMwVbj4pl4CUxTIahyvw5dyVSY",
    "filename": "C1_050_Yhudee_A8.pdf",
    "sizeBytes": 3267164
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1swg4FFTIK5HSEYDmkuCbGZdG_gvH4euU",
    "filename": "C1_051_YooHoo_A5.pdf",
    "sizeBytes": 20037504
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1Cgfn2M2QOdz59OuDi79LuRFqyb2_su7v",
    "filename": "C1_051_YooHoo_A8.pptx.pdf",
    "sizeBytes": 1367924
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "19scy-Im_HiuR7hYJyEYFB76EpsQAnsWb",
    "filename": "C1_056_Lukthamdai_A5.pdf",
    "sizeBytes": 113154
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "19N5mGVtqDUv7WxV5yHaLcE4wgajP7CSV",
    "filename": "C1_056_LukThamDai_A8.pdf",
    "sizeBytes": 2091101
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1eexZrR8G--vTQIQk48onzUGf3O2BnC96",
    "filename": "C1_Nith_A5.pdf",
    "sizeBytes": 8433831
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "163G_Q9yuhwZ3icoC0ZN13tueR0F3BLSp",
    "filename": "C1_NITH_A8.pdf",
    "sizeBytes": 1586444
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1L-kwumq5yJmFiJyjCIL237DjpVCNTJj1",
    "filename": "C1_THAILAND FREELANCE_A5.pdf",
    "sizeBytes": 818768
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1EmeYlXxhbKLMksqoJaFnqjEfUdtnMrkW",
    "filename": "C1_Thailand freelance_A8.pdf",
    "sizeBytes": 1190040
  },
  {
    "cohortId": "C1",
    "slot": "a5",
    "fileId": "1bcWhLmo2Ce3nMGTvAJSo0u2Y0OTq1nfy",
    "filename": "C1_TidTor Platform_A5.pdf",
    "sizeBytes": 484921
  },
  {
    "cohortId": "C1",
    "slot": "a8",
    "fileId": "1GRdDMf2C-j-AYBvZeLfnecB7ETrO9pzq",
    "filename": "C1_TidTor Platform_A8.pdf",
    "sizeBytes": 1210203
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1gwW2xsvhcyP4SolHyxvoW55lBk3PE_ag",
    "filename": "C2_001_21Lab_A5.pdf",
    "sizeBytes": 18901934
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1QK3sjNNlxe1Yk4iJgCBPW99o2Ab1nc_L",
    "filename": "C2_001_21Lab_A8.pdf",
    "sizeBytes": 43742686
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "16lWCkVzHn4ILLDfd36nWeJQPT3MKHJqq",
    "filename": "C2_002_ABBY_A5.pdf",
    "sizeBytes": 2302901
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1jFiSSfC3y_oX-XxiCHc6ymJ7SJrHqGmS",
    "filename": "C2_002_ABBY_A8.pdf",
    "sizeBytes": 2241455
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1oq76zOuPaCJY5HBH8mteIU0QLdQOnu3p",
    "filename": "C2_006_Ba Ba Bears_A5.pdf",
    "sizeBytes": 6351712
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "148slwKBDQVnk6R1QI-ynhZHIPCy_RFZZ",
    "filename": "C2_006_Ba ba bears_A8.pdf",
    "sizeBytes": 11507046
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1xyGNIqbv6dS6fQpW9wzFb2wt_y1sgWFf",
    "filename": "C2_009_Bidable_A5.pdf",
    "sizeBytes": 1206670
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1iH-OglRhRaWO06uu3p5Q7PyEw8gy56Vm",
    "filename": "C2_009_Bidable_A8.pdf",
    "sizeBytes": 1770700
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1mgtXC5xuUpF4Lgv7QHHqGS1PWkEL8plj",
    "filename": "C2_016_Digital4Peace_A5.pdf",
    "sizeBytes": 1887151
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1ZFv2ktFDhfRrlKzJnP29y3hd40kofbWG",
    "filename": "C2_016_Digital4Peace_A8.pdf",
    "sizeBytes": 3699646
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1X0jYeD4bVuGwYI68p_whMFEqHLtFPJco",
    "filename": "C2_019_Fika & Sustainabilitie_A5.pdf",
    "sizeBytes": 1331186
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1NLNPRT8xQJ5cWXsWlKcuQIERbDoEqFjI",
    "filename": "C2_019_Fika & Sustainabilitie_A8.pdf",
    "sizeBytes": 1475390
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1QJFhf3Hez5DjXL4nYMwi-CtupnuEqSnt",
    "filename": "C2_020_Food Busters_A5.pdf",
    "sizeBytes": 2835598
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "16wIsauToDnH2h1g3RRrQXI8-17KZKhzd",
    "filename": "C2_020_Food Busters_A8.pdf",
    "sizeBytes": 4001760
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1J9IQvcqIbyhL6wQKIAobmmW1WrSQzK5B",
    "filename": "C2_021_GIFTINY_A5.pdf",
    "sizeBytes": 7252219
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1Ieevlci4aE2eDz1nd4C5WyHbWtcUkg_j",
    "filename": "C2_021_GIFTINY_A8.pdf",
    "sizeBytes": 16400595
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "16P0LMj4_XsLTggjUVtSeu-RRQqnJWLAd",
    "filename": "C2_025_InDistinct_A5.pdf",
    "sizeBytes": 2504977
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1XvZDIXQnXfH9_skQJEMIW1vcFaj8E2k-",
    "filename": "C2_025_InDistinct_A8.pdf",
    "sizeBytes": 7567952
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1rdtQ8kLw9njMG4yQtGxN4rnQD3RxC1Wp",
    "filename": "C2_028_Last Words_A5.pdf",
    "sizeBytes": 1972167
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1-emC0sC2lHnTefJ5MnOYlMu4utqo_QJ3",
    "filename": "C2_028_Last Words_A8.pdf",
    "sizeBytes": 1958082
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1zhcOXB1oHuoLImECR8faSySxl5M18YG_",
    "filename": "C2_029_LUNAR_A5.pdf",
    "sizeBytes": 5340245
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "11IX5oYKqDaPBTy9Gf0gV3ldg88oLHiGx",
    "filename": "C2_029_LUNAR_A8.pdf",
    "sizeBytes": 4679591
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "16MIADt0sL7erNgFqXuqDk6HWArqR6ON4",
    "filename": "C2_030_MERGE_A5.pdf",
    "sizeBytes": 3964371
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "17YhOR-5g1CN6GZLuucf2H3hL-4S06qRJ",
    "filename": "C2_030_MERGE_A8.pdf",
    "sizeBytes": 4681269
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1Zvjh6z9ieBkE8codQrCSaMcxVqwJf8sr",
    "filename": "C2_033_nicetynine_A5.pdf",
    "sizeBytes": 5106972
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1VBO4vQQWU-W7RPvkLT6yvFVhAr9aZmq1",
    "filename": "C2_033_Nicetynine_A8.pdf",
    "sizeBytes": 7708581
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1QH2iIvT5xXsCxY3_OO_Dp7INQl2qVUqR",
    "filename": "C2_038_Pingkaii_A5.pdf",
    "sizeBytes": 928282
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1rBo8_JRac3JwYpzZO1cAUZI3c5S5uD-s",
    "filename": "C2_038_Pingkaii_A8.pdf",
    "sizeBytes": 1024282
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1kzX-25N7mGMMGm-SUGZyy3t7yASLonld",
    "filename": "C2_039_PuifAI_A5.pdf",
    "sizeBytes": 1745195
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1jaLYAhouX7cPvg4qu8_XHTN7ASnq5aqa",
    "filename": "C2_039_PuifAI_A8.pdf",
    "sizeBytes": 1846759
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1IRWRzstUcQfgW9AooYMWacWfC9eA5_Kp",
    "filename": "C2_041_Quadoptical_A5.pdf",
    "sizeBytes": 662272
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1zbUHbyOaEN57ekJK3NQFXc47ApqRSRyh",
    "filename": "C2_041_Quadoptical_A8.pdf",
    "sizeBytes": 920226
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1KGukBXV2902qSAdOu-JpAOfXhhi_5Pwy",
    "filename": "C2_042_Rapiddle_A5.pdf",
    "sizeBytes": 1211702
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1VxjWEUQnEnEOnXrnHVi9lIQG7QmZlfRw",
    "filename": "C2_042_Rapiddle_A8.pdf",
    "sizeBytes": 1061937
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1N-u3LpsYpU_FIonQAuQk6TiG4FWxQTT6",
    "filename": "C2_043_Room 32_A5.pdf",
    "sizeBytes": 2145800
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1b5cu6qBVmONxagX8fer3nPSsnC5Qvjat",
    "filename": "C2_043_Room 32_A8.pdf",
    "sizeBytes": 2150509
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1scbG4MzgoxSPAzuAQsbd1e3a2Q8IiCnZ",
    "filename": "C2_044_SOPet_A5.pdf",
    "sizeBytes": 5094101
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1jJU0lHt1zRUDtSJq9F4S9qSdT2ETcVgp",
    "filename": "C2_044_SOPet_A8.pdf",
    "sizeBytes": 10397799
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1aXDyFz4DZn_1yAcED_PlsvlGlvxInOYk",
    "filename": "C2_046_Team Success_A5.pdf",
    "sizeBytes": 26393792
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1bTbzpf-z3HOvQVRIMjYgs2fni7Gi7-eB",
    "filename": "C2_046_Team Success_A8.pdf",
    "sizeBytes": 2444062
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1KgAs_v4X54TyeempML97AFvurVfvR8FS",
    "filename": "C2_051_Uprank_A5.pdf",
    "sizeBytes": 5119421
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "13p5eixABHyCpPl5uh4-J59TZ5CPCe3-x",
    "filename": "C2_051_Uprank_A8.pdf",
    "sizeBytes": 2267302
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1iDzVVbptKh698BHYVlWRIAoOdDqmbOmb",
    "filename": "C2_053_VRMed_A5.pdf",
    "sizeBytes": 22323794
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1nbOQd9DnD17Ljf2T28GvW7RBCmdFRC22",
    "filename": "C2_053_VRMed_A8.pdf",
    "sizeBytes": 24417515
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1DJvDzy8TcK52Jisdup4647qooQ-tOakU",
    "filename": "C2_055_Wang_A5.pdf",
    "sizeBytes": 55693
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1zY7tkxrozFttwwdmDI37Am7oarurVPnk",
    "filename": "C2_055_Wang_A8.pdf",
    "sizeBytes": 51737553
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1VPlsLkHboGcpd2pNiIbkAm9KEIrAwYAd",
    "filename": "C2_058_Monoceros_A5.pdf",
    "sizeBytes": 1035971
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1XEXTGFDjZMvbw9xlS-MSciwnEX6MJ24F",
    "filename": "C2_058_Monoceros_A8.pdf",
    "sizeBytes": 1206208
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1ujfdL-oli4m_x6Pk8HJCCT5ve5lrmQyI",
    "filename": "C2_060_Aunjai IoT_A5.pdf",
    "sizeBytes": 362290
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1RxHVlx75nwEco4Lbas75nveMekWlvz7x",
    "filename": "C2_060_AunJai IoT_A8.pdf",
    "sizeBytes": 510202
  },
  {
    "cohortId": "C2",
    "slot": "a5",
    "fileId": "1WcDK8AmpbasDOf4SDjwk4Prj7ivnH0_n",
    "filename": "C2_061_@WISE_A5.pdf",
    "sizeBytes": 1274875
  },
  {
    "cohortId": "C2",
    "slot": "a8",
    "fileId": "1zlth6_xEBhUb1olglxTln0RSHtYkEEQd",
    "filename": "C2_061_@WISE_A8.pdf",
    "sizeBytes": 848552
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1N5xYkbpqj_hO2m3FHfVsOvCHLhYqimiR",
    "filename": "C3_001_Advisable_A5.pdf",
    "sizeBytes": 868093
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1_5hsMQ6GynlvlCXu6S3-wxcPxipiGvW0",
    "filename": "C3_001_Advisable_A8.pdf",
    "sizeBytes": 1407040
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1H-v-DE9JS9WDCZI76QhNEfHqOFW9jXFH",
    "filename": "C3_002_BACCOM_A5.pdf",
    "sizeBytes": 21192579
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1LMSjli6Y1ntn-F-AuNNDo2XeytNWu8sP",
    "filename": "C3_002_BACCOM_A8.pdf",
    "sizeBytes": 16675729
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "12D4X6tVzVFiG0b2IkGHeG-Kvj3-DAk4D",
    "filename": "C3_003_BeautyBestFriends_A5.pdf",
    "sizeBytes": 1136582
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "15mzk_B-1QcEX-9L1bJE8aPic-X28v64V",
    "filename": "C3_003_BeautyBestFriends_A8.pdf",
    "sizeBytes": 697325
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1UlB4fc4kWAaMucmwAxDKQidml_WBdLrl",
    "filename": "C3_004_Botio.io_A5.pdf",
    "sizeBytes": 12590228
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1OdtOeob6gTn4drw65TOpxeesQDZ4R8vq",
    "filename": "C3_004_Botio.io_A8.pdf",
    "sizeBytes": 11248550
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1q7piKyc-FEEFQZoCnDkK6VdiL8QDjEfG",
    "filename": "C3_006_Cleartoo_A5.pdf",
    "sizeBytes": 1654697
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1S_ZNUs8zLqeSYzz0bwY7qYLWP6a87c--",
    "filename": "C3_006_Cleartoo_A8.pdf",
    "sizeBytes": 1883135
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1dkt1vq6diD75wEAKTXlysqscBQQ32Huh",
    "filename": "C3_007_Decarb_A5.pdf",
    "sizeBytes": 6507849
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1kqXnFfsLB1rKEBF5OGyOO-UfpcimW15d",
    "filename": "C3_007_Decarb_A8.pdf",
    "sizeBytes": 4888421
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1beAu4MjZHjc55l6igETwmgQ2Ppr8LhUZ",
    "filename": "C3_008_Digix_A5.pdf",
    "sizeBytes": 3479843
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1VrOCdbJZ5k8tAOBOU2t666EoMzyKG2uM",
    "filename": "C3_008_Digix_A8.pdf",
    "sizeBytes": 3449645
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1wDR8srS6H8574kD4AkbXYDlDCpnKhX93",
    "filename": "C3_010_Ecolotech_A5.pdf",
    "sizeBytes": 22612031
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1UdzGvKB8RHH18pr6nqhctq_3tJRQTrq6",
    "filename": "C3_010_Ecolotech_A8.pdf",
    "sizeBytes": 757052
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1sILce9Ibmf0ziTUvoeJf023zDeUOX1Hu",
    "filename": "C3_011_Energy Of Thing_A5.pdf",
    "sizeBytes": 947757
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1VZ7c1u6Qz_N9VLhBwklLavgCDcCEA4O6",
    "filename": "C3_011_Energy of Thing_A8.pdf",
    "sizeBytes": 721386
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1gTUOUyG1lPMYtTmUUjLLFD12tjGH3D0r",
    "filename": "C3_013_EVO (M.A.A.S TEC)_A5.pdf",
    "sizeBytes": 5432030
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1AMqHa_yYXla6Qg0H1-NPiyd1-SLhYYnE",
    "filename": "C3_013_EVO (M.A.A.S TEC)_A8.pdf",
    "sizeBytes": 5957634
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1dAsPFuxLAh3i9STGa2t1pyvzqZ6VGOzQ",
    "filename": "C3_014_Finddive_A5.pdf",
    "sizeBytes": 3757102
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1XGSpVcgw9TyzNm8rkjmXZnpMXOuVoJ6J",
    "filename": "C3_014_Finddive_A8.pdf",
    "sizeBytes": 5107023
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1ThCjimaFZYqd8dQpNlKZrTt_TSx9B6cI",
    "filename": "C3_015_FitSloth_A5.pdf",
    "sizeBytes": 8757953
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1u8zEyIqvtPfIEyabs8iE80OY1wnzI95q",
    "filename": "C3_015_FitSloth_A8.pdf",
    "sizeBytes": 10754695
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1e8sJIAwJJNncAvEXywUAO7XctLzyF4JQ",
    "filename": "C3_016_FlowAccount - Mobile POS_A5.pdf",
    "sizeBytes": 2650469
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1S3ZueEX7smO_bHwcNj1MnW4CkyyRA6VP",
    "filename": "C3_016_FlowAccount_A8.pdf",
    "sizeBytes": 2194854
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1RLAMxYzQjj27nKWUdylq93_BSE_ePrvQ",
    "filename": "C3_017_FoodDee Delivery and Booking_A5.pdf",
    "sizeBytes": 975031
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1D5xGbZfPltxR2sHBy3tYY7v7fhXhT6hP",
    "filename": "C3_017_FoodDee Delivery and Booking_A8.pdf",
    "sizeBytes": 905690
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1HnLqpGuAcFdu2XdUNHaJ64cbsGsM_Z3M",
    "filename": "C3_018_Gaorai_A5.pdf",
    "sizeBytes": 14706480
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1bk6W3vRz53oBt04wrMI6IjVabmQhPf4N",
    "filename": "C3_018_Gaorai_A8.pdf",
    "sizeBytes": 14765559
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1b3Q506sbLZ6MQbvm9qGbC-zi3wHmqT-V",
    "filename": "C3_020_GoTrekking_A5.pdf",
    "sizeBytes": 3755008
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1hnjKFvNJwX1bWY9NnAfAOQGnyxBSpi7O",
    "filename": "C3_020_GoTrekking_A8.pdf",
    "sizeBytes": 3788014
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1Ma-hZPnnRQNIrFHGcrofhJJxVYbcxL9M",
    "filename": "C3_022_HealthTAG_A5.pdf",
    "sizeBytes": 3991535
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1F1TBJWPTc_f_C3D5bgPJqKpgoWM38FPv",
    "filename": "C3_022_Healthtag_A8.pdf",
    "sizeBytes": 29996992
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1n0gVuBwUorBsDk2EVdDtZOV5dt7KX6cX",
    "filename": "C3_023_Homie More_A5.pdf",
    "sizeBytes": 1648694
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1plYnXr-Y0sUK5d9MsCq0PNhdP2VutOVa",
    "filename": "C3_023_Homie more_A8.pdf",
    "sizeBytes": 3591865
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1l8lMm6vQFFT_t-4B8j5Q918AQkoQCT6p",
    "filename": "C3_024_iFaem_A5.pdf",
    "sizeBytes": 1967852
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1mSaCZ1gXiU755UKc2-z1Yi5oMgQtnFDX",
    "filename": "C3_024_iFaem_A8.pdf",
    "sizeBytes": 3710387
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1Wx6U1DLOX-8FXgznrcsTvVSe-_zaD2_S",
    "filename": "C3_025_iFlowtech_A5.pdf",
    "sizeBytes": 47665111
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1Igyk4BSdRzVqxD9f4rJHBWFYpd9HyDIE",
    "filename": "C3_025_iFlowtech_A8.pdf",
    "sizeBytes": 40275842
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1C3iiGQxRK7b_R8nUiguhbqBbkmMsnyOG",
    "filename": "C3_028_Joy Ride Thailand_A5.pdf",
    "sizeBytes": 49069258
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "11WiX9NVOVVtENt0aPL6F44nGAJi1BZJt",
    "filename": "C3_028_Joy Ride Thailand_A8.pdf",
    "sizeBytes": 9113505
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1ZnZobK8XUlsbof60swpcPVaFUGiSYWF3",
    "filename": "C3_029_Keramos Technology_A5.pdf",
    "sizeBytes": 17708128
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "11_9cVOpVD82YaqhExW03pM8R_7GrwTfW",
    "filename": "C3_029_Keramos Technology_A8.pdf",
    "sizeBytes": 18972684
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1Cxe9plP9HhfuWI7PtC0GSkvwgGSWFdVO",
    "filename": "C3_030_LEET CARBON_A5.pdf",
    "sizeBytes": 2683045
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1eGs-bmcR5TI2e3FYGdfh2saw2GwdZIKg",
    "filename": "C3_030_LEET CARBON_A8.pdf",
    "sizeBytes": 3383967
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1Kj0b8F14OSKpyf3fUh2wPfabfSNwOArt",
    "filename": "C3_031_Likelaw_A5.pdf",
    "sizeBytes": 890480
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1wVGHD74MckfUfZ314n7Xfm_obkVvQ3cd",
    "filename": "C3_031_LikeLaw_A8.pdf",
    "sizeBytes": 657509
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1Zmyvp9kSTkEQ4hrvKEi11io0d4nZPIWH",
    "filename": "C3_032_LocoPack_A5.pdf",
    "sizeBytes": 3149875
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1tJjSbD5Lv_VQ5fUNFbbmnoyTirsSpidN",
    "filename": "C3_032_LocoPack_A8.pdf",
    "sizeBytes": 2246738
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1SuRy3FGx8acBGaHgIXCJSCU8xQSjL2ES",
    "filename": "C3_033_Mooz_A5.pdf",
    "sizeBytes": 11635758
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1DH37LH_v8vzIk7sKyNIEDLjaPu6JkYhD",
    "filename": "C3_033_Mooz_A8.pdf",
    "sizeBytes": 6123313
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1Flrkh71r47X5Ve7UTI18w7GSxs4fywkJ",
    "filename": "C3_034_Nextate Technology_A5.pdf",
    "sizeBytes": 23857672
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "12EWkOzF0z679FMsFhxx1Z1syyhEfYQuO",
    "filename": "C3_034_Nextate Technology_A8.pdf",
    "sizeBytes": 9498847
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1NeqTwUI8xmqcaboaQJrw2O1ncSexa_KD",
    "filename": "C3_035_Oho Chat_A5.pdf",
    "sizeBytes": 5480861
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1usBzES-D9i2-9cEfusDA48cwvfgXP9P_",
    "filename": "C3_035_Oho Chat_A8.pdf",
    "sizeBytes": 12144957
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1pxioCeL81GnZZ7J-64zzJbOO0mryYhoA",
    "filename": "C3_036_OLDK_A5.pdf",
    "sizeBytes": 2137419
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1Cggk65ffq9UJw10yWEL7fKR_07EXHcHr",
    "filename": "C3_036_OLDK_A8.pdf",
    "sizeBytes": 5493104
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1m7d1bjDCVjGP-6Np86JaNkM5xpHoHkxX",
    "filename": "C3_039_Pacific 5_A5.pdf",
    "sizeBytes": 7396384
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1_02xms2EzkwSl5dgp4MwTDnxiFrVL8A8",
    "filename": "C3_039_Pacific 5_A8.pdf",
    "sizeBytes": 10451719
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1_LnXQsnKGk-UY2c-AWBhC_059mutuLcY",
    "filename": "C3_040_PetPaw_A5.pdf",
    "sizeBytes": 5408928
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1j0LZswFh90UvAH-xvtsnmm4yF7BywfDT",
    "filename": "C3_040_PetPaw_A8.pdf",
    "sizeBytes": 15783781
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1A1NlLcngA9A5GVZwIk0KZU9btoG7CRPe",
    "filename": "C3_045_ROLLBOX TEAM_A5.pdf",
    "sizeBytes": 26416983
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1ZCdfbgaiovxbZfcurjzoYI7Jj24XfoOM",
    "filename": "C3_045_ROLLBOX TEAM_A8.pdf",
    "sizeBytes": 49296131
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1mPI6cPDsAEFh-kHisSrhS4biUB6A9jFG",
    "filename": "C3_047_songholder_A5.pdf",
    "sizeBytes": 8139249
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1cGW9MjOYm6F7d_Y7Z-8dckDjwNwOwtCw",
    "filename": "C3_047_Songholder_A8.pdf",
    "sizeBytes": 162098
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1Aonp18wzrA_x_ubLBHYcbjUvB-3PqXqd",
    "filename": "C3_049_SwagOn_A5.pdf",
    "sizeBytes": 6477790
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1qRw0edUBgQ5tbH3nWJMuu3HzSHx78SbD",
    "filename": "C3_049_SwagOn_A8.pdf",
    "sizeBytes": 18569066
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "14MIZLTYTpzC0eUvfDE6ZQjNLzG1KtKTa",
    "filename": "C3_050_Swoop Buddy_A5.pdf",
    "sizeBytes": 19496436
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1fEtccAbnWQfCdhSjqz2GH93M62E-zf8P",
    "filename": "C3_050_Swoop Buddy_A8.pdf",
    "sizeBytes": 18871614
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1ZjAQJmnDnuHPUMjBimJFQjKXBT4Y97ES",
    "filename": "C3_051_Talk to PEACH_A5.pdf",
    "sizeBytes": 3840330
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "15cxYLevyHMqQkuqXhClr9xmP4v3GjQxy",
    "filename": "C3_051_Talk to PEACH_A8.pdf",
    "sizeBytes": 2746570
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1M2m0TOYsPy2apW2AeOeqLQ4t8yXYDK7Z",
    "filename": "C3_052_ThaiHand Massage_A5.pdf",
    "sizeBytes": 10192994
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1wEzJ6bB3B5eo_cxkwPe6TZQT5HaqoI55",
    "filename": "C3_052_ThaiHand Massage_A8.pdf",
    "sizeBytes": 17855842
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1gbsjNyMTabZ6a1lMng8wZU-IyZUEHOb6",
    "filename": "C3_054_The KPI Plus_A5.pdf",
    "sizeBytes": 1838687
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1S6ojYwXJmSA0_fxhEm44uecDZ7Ui1WVp",
    "filename": "C3_054_The KPI Plus_A8.pdf",
    "sizeBytes": 1175652
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1XDID56PSDfjf79Ny20n1l14c7ZlefdGq",
    "filename": "C3_055_Unizorn_A5.pdf",
    "sizeBytes": 3860160
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1GNkMzVcyTHYHcsDLnGaKLEIGSTj9GutD",
    "filename": "C3_055_Unizorn_A8.pdf",
    "sizeBytes": 3958145
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1OTtiiokIOMI5mnyIZ8diCw6YKP6_I4JH",
    "filename": "C3_056_Volutist_A5.pdf",
    "sizeBytes": 3520336
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1gwdsyKwXAGeq2FxpwoYP9I0guNFwodTL",
    "filename": "C3_056_Volutist_A8.pdf",
    "sizeBytes": 2228131
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1d11bKTBt4t07rlZr4chDtyZkv24bLCRi",
    "filename": "C3_057_Vulcan Coalition_A5.pdf",
    "sizeBytes": 9084250
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1OB4D1AGAZiBihoVSeFCqWQJ2wxf8ffdr",
    "filename": "C3_057_Vulcan Coalition_A8.pdf",
    "sizeBytes": 11886040
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1or1lJFNdqsRT5QhMwYoh5rnIqQMXkkwh",
    "filename": "C3_058_Wolf Spirit_A5.pdf",
    "sizeBytes": 3102755
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1LlnxesaQPCpKx9tUsvHgFPWPR5jJ0owb",
    "filename": "C3_058_Wolf Spirit_A8.pdf",
    "sizeBytes": 6163092
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1U28fZipEKUrLp0vBH1K2jtn6VI7HAd7i",
    "filename": "C3_059_Work@_A5.pdf",
    "sizeBytes": 660374
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1zEjRpCQHIVgEzxpK2tT7iOq3n-YbxuX1",
    "filename": "C3_059_WORK@_A8.pdf",
    "sizeBytes": 1429684
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1HebCMvopLFVXO51QXZs61vpzlgXLwBI0",
    "filename": "C3_060_Yakya_A5.pdf",
    "sizeBytes": 9442889
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1r18TYAdB2P3kFTFppugQg714MGl1SSMw",
    "filename": "C3_060_Yakya_A8.pdf",
    "sizeBytes": 4796821
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1aayK4i_zWwaqOWKE2sUU_xqvQx-7B1eg",
    "filename": "C3_061_Young In Heart_A5.pdf",
    "sizeBytes": 3502719
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1qXW6GZlRNPXYq5mRwVjfkqhqB1oak3JM",
    "filename": "C3_061_Young In Heart_A8.pdf",
    "sizeBytes": 2554237
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1kDfJbB-WLZojAbe44h_pAKLN0uwkjf4z",
    "filename": "C3_063_Athena_A5.pdf",
    "sizeBytes": 10001976
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1k4dpJeEemOv1uh0RpdtVrHlostZ5akjy",
    "filename": "C3_063_Athena_A8.pdf",
    "sizeBytes": 12296859
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "1f963Cqf97RtaYMLRccWPR72u9pcEF8-3",
    "filename": "C3_064_Avalon_A5.pdf",
    "sizeBytes": 672953
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1x0eb5cezBXJse80FnyYApDl5xHj_wj0E",
    "filename": "C3_064_Avalon_A8.pdf",
    "sizeBytes": 1875341
  },
  {
    "cohortId": "C3",
    "slot": "a5",
    "fileId": "17AwUPZdY6YFqZIx9DIQz9QSsy7oNrkUT",
    "filename": "C3_065_EV_A5.pdf",
    "sizeBytes": 1139984
  },
  {
    "cohortId": "C3",
    "slot": "a8",
    "fileId": "1sLhp5z51OKjUsMHJPiNw4ErNKVHFeMQ4",
    "filename": "C3_065_EV_A8.pdf",
    "sizeBytes": 1124201
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "18pNUHIP5GPj6mpxVM2rhsz07NzsmVbtL",
    "filename": "C4_001_Aden_A5.pdf",
    "sizeBytes": 19546825
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1FBadtGRls6gFjUTXJ62UqiAHEATuhfSp",
    "filename": "C4_001_ADEN_A8.pdf",
    "sizeBytes": 1002713
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1vDuMNcGLgjriwSsKd5Ck211isHgXsljN",
    "filename": "C4_002_5-min Pitching for ArokaGO Platform_A8.pdf",
    "sizeBytes": 18567
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1O2slZJOyElFryBRMkDATip9fkbTa9uXB",
    "filename": "C4_002_ArokaGO_A5.pdf",
    "sizeBytes": 7429239
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1j4tgRNhDlFkwjhyYXVHjpl-epMFetr44",
    "filename": "C4_002_ArokaGO_A8.pdf",
    "sizeBytes": 65974520
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1jWSEDBxIf_DeJL7MGNPdD5gvd9vqHSZU",
    "filename": "C4_003_Artmosphere_A5.pdf",
    "sizeBytes": 3267653
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1n5hr7ztQ6qdNoPAkJ0lrkhiP8OwmB-sd",
    "filename": "C4_003_Artmosphere_A8.pdf",
    "sizeBytes": 4831508
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1rZkPgX8PTypfA6yJL6zuTg8eiU0WHGp7",
    "filename": "C4_004_Atelo_A5.pdf",
    "sizeBytes": 17685903
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1GmdBG1JGtpzN65ou03dzdZTduuE_SYhx",
    "filename": "C4_004_Atelo_A8.pdf",
    "sizeBytes": 22017550
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "18ww7VzI0GuV2gqBYoS2gwnNcZuW9l7gb",
    "filename": "C4_005_Berry_A5.pdf",
    "sizeBytes": 3636882
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "16nFQx5qDDNjFN0_g7RuYBdHDVMFPc41O",
    "filename": "C4_005_Berry_A8.pdf",
    "sizeBytes": 3756542
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1LAPEh5Qqjg2ZrJzMEJjZ95gRkE_sEHUO",
    "filename": "C4_006_Bio ink Co., Ltd._A8.pdf",
    "sizeBytes": 3377804
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1yEU8Et0YRBbJlJwVYQI7BptDRwbWcTXh",
    "filename": "C4_006_Bio ink Co.,Ltd._A5.pdf",
    "sizeBytes": 2865038
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1pQPTmtJaXUAaD71FEDQ4Z-izprxlyT4F",
    "filename": "C4_006_Bio ink Co.,Ltd._A8ppt.pdf",
    "sizeBytes": 4971394
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1xaI4LO36U49Xg_u9uL_Ux5FZNTCvL-Zv",
    "filename": "C4_007_BKK Management Group_A5.pdf",
    "sizeBytes": 2638685
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "18hhr8VjBlG3wPBMr6EubKRLT8x7bN9I0",
    "filename": "C4_007_BKK Management Group_A8.pdf",
    "sizeBytes": 2936797
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1sTtorfDA5MJTNPnF2yfZXPg2fVZ-FOAy",
    "filename": "C4_008_Blue Oak_A5 v2.0.pdf",
    "sizeBytes": 1980031
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1L4jdmXqi9CwI5HQqVTTXAOEsEjhxpYFk",
    "filename": "C4_008_Blue Oak_A5.pdf",
    "sizeBytes": 91241
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1RsHBUYE-uvNlf5NNnu68CVAj2GIt9MuF",
    "filename": "C4_008_Blue Oak_A8.pdf",
    "sizeBytes": 2001388
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "13wwGe6UID-A5_NkELoLnkvUvB6JE_WCk",
    "filename": "C4_009_CERT+_A5.pdf",
    "sizeBytes": 1877686
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1OhNce8E2OiqkJ8kFGb1uu939tEJkz7JG",
    "filename": "C4_009_CERT+_A8.pdf",
    "sizeBytes": 2951212
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1uOh39hropFKXvrhsEf9hAnbxXLZTOiJW",
    "filename": "C4_011_Eyequila_A5.pdf",
    "sizeBytes": 11956794
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1DU77MuicKwza3lKCQGL2TME1SsRRQI7D",
    "filename": "C4_011_Eyequila_A8.pdf",
    "sizeBytes": 11357820
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1qaAwBAhRy0lGNGNeBnqikOoB-5vHIzgv",
    "filename": "C4_012_Favpo_A5.pdf",
    "sizeBytes": 2912003
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1uGmDXoMb9oe_UbV4pzJhzkalgu-pRvTd",
    "filename": "C4_012_Favpo_A8.pdf",
    "sizeBytes": 3701981
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1N9YlNEM3CO0AYz6OlSOw8OBORtwDdMfx",
    "filename": "C4_014_Futurefund_A5.pdf",
    "sizeBytes": 10129740
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1meihi09c23NCNo18ZSqcf2fmcOfGsqxf",
    "filename": "C4_014_Futurefund_A8.pdf",
    "sizeBytes": 11241840
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1c5A_29Llo4mbuoIBzWPfGIhrwQOkaHae",
    "filename": "C4_015_Fuzik Connex_A5.pdf",
    "sizeBytes": 10326623
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1qK7OZbXNF1vyoYKOwYmmNRd8p5AdeCHq",
    "filename": "C4_015_Fuzik Connex_A8.pdf",
    "sizeBytes": 5927024
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1lzajcihpH_QjrVr8UaYXhhKJNYUHCn4o",
    "filename": "C4_016_GATI Team_A5.pdf",
    "sizeBytes": 4069818
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "18s3PfeIDHjkoAdMBGhdpmM--u_TRUDKX",
    "filename": "C4_016_GATI Team_A8.pdf",
    "sizeBytes": 4729335
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "14rr23MwmG2uEGYDa_VtFNtwgrppvHTaK",
    "filename": "C4_017_Geerang_A5.pdf",
    "sizeBytes": 17563777
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1SibDY9D5MkYZP63xbncZxpj0oqPeC9-s",
    "filename": "C4_017_Geerang_A8.pdf",
    "sizeBytes": 11380098
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1zCWT00v2c8TUBfRsY4haVq9OWVQ4xk0S",
    "filename": "C4_017_Geerang_A8.pdf",
    "sizeBytes": 11272779
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1Un7JinYP_CIAp_d1wdeB_h42IN37-qao",
    "filename": "C4_018_Global R&D_A5.pdf",
    "sizeBytes": 791499
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1bTGKUR0nTH81UFfzoSuCzCeimPpsq-uz",
    "filename": "C4_018_Global R&D_A8.pdf",
    "sizeBytes": 3558828
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1FhHBkTdHQQeinmrL_Vlzbo4sVkpVjgyK",
    "filename": "C4_019_Greennex_A5.pdf",
    "sizeBytes": 16129897
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1CZcioSldxEiRPCwEoPhexCiM_JJ2bfVi",
    "filename": "C4_019_Greennex_A8.pdf",
    "sizeBytes": 7181239
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1KuvDruJlI8UmSucoGSJvpTcsUswJ5Fzp",
    "filename": "C4_020_Happy Ground Co,.Ltd_A5.pdf",
    "sizeBytes": 49870820
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1qSwL05e6EgiC_ZAfy4Qst_lL31W-_VQ7",
    "filename": "C4_021_HEKA (ThaiFit)_A5.pdf",
    "sizeBytes": 6159983
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1lUIwB1Krh3JH6-HNSKbrt8ejZ14OgBx-",
    "filename": "C4_021_HEKA (ThaiFit)_A8.pdf",
    "sizeBytes": 1320134
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1nvrpbcRP3DYt687ZUMMRrB7xgzr51iMA",
    "filename": "C4_021_HEKA (ThaiFit)_A8(Pitching video).pdf",
    "sizeBytes": 147449
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1bLpMewVtNvov5j2uxlmJ6Q-BRKqQ0rSI",
    "filename": "C4_023_Hospify_A5.pdf",
    "sizeBytes": 45520186
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1jSqRGypI2cj86XwRNdfJ2DYnmpWVL4tn",
    "filename": "C4_023_Hospify_A8.pdf",
    "sizeBytes": 32982242
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1KsT6XbmDQ6dsJigm3gTRP6-SLqFMJEpW",
    "filename": "C4_024_Jaifull by NEXEP Health Solutions_A5.pdf",
    "sizeBytes": 9075909
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1ZOl3YzrW3KpJnDYdLm16jNRGIILB1e_5",
    "filename": "C4_024_Jaifull by NEXEP Health Solutions_A8.pdf",
    "sizeBytes": 10753034
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1U64uNOo0-jixG94Z1DliXgYpaYfeXAgw",
    "filename": "C4_024_Jaifull_A8(Video).pdf",
    "sizeBytes": 9153517
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1V4QWt_oiqARy9Um59BXgIba1VjvBnPZH",
    "filename": "C4_026 _Kaona application_A5.pdf",
    "sizeBytes": 1938147
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1fm7aHWqnYuDZWIBtYaihbGnUuJKKjvzm",
    "filename": "C4_026_Kaona application_A8.pdf",
    "sizeBytes": 3548452
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "12KFfnSLWnoRZuofTe6nEYnFTzFHxvJ1J",
    "filename": "C4_027_Keen Profile (Thailand) Co.,Ltd._A5.pdf",
    "sizeBytes": 4886287
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1fmXK8kn8blAsMbMy0XQOM-wCDIEmch3Q",
    "filename": "C4_027_Keen Profile (Thailand) Co.,Ltd._A8.pdf",
    "sizeBytes": 5597462
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1Fw0HXc5OETEY0Zq4Rc5zQputCL7fU5pg",
    "filename": "C4_028_Link Together_A5.pdf",
    "sizeBytes": 8385586
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1d140ILBIZzBHDJoXlDezj30EqH6NAzZc",
    "filename": "C4_028_Link Together_A8.pdf",
    "sizeBytes": 14041006
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1JavsvUgVM7m6-j-gpUCHrJvBsDKjOVrK",
    "filename": "C4_029_Meya_A5.pdf",
    "sizeBytes": 17275951
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1ZQzlIdyOUIHJQU4hZ9YID11GoR2RSs3Y",
    "filename": "C4_029_Meya_A8.pdf",
    "sizeBytes": 1907025
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1SHvzndOdoitWlM0t548BMfbkMopMzQlJ",
    "filename": "C4_030_Modgut VDO_A5.pdf",
    "sizeBytes": 59952
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1cA-zTkdCllQJ4KSLEcPrwwmfXbKX5EkE",
    "filename": "C4_030_modgut_A5.pdf",
    "sizeBytes": 2243454
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1QCt4Wl4UEKZRVA_8BPHuR8RBE4n1FOGf",
    "filename": "C4_030_Modgut_A8.pdf",
    "sizeBytes": 2589722
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1HEDSg_nFLAB4-fp1rn4U4tSwijwU1LjY",
    "filename": "C4_031_MorOnline_A5.pdf",
    "sizeBytes": 34091275
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1OVQuY3I9sedcB7uxXgLKmQfaubuUxAQh",
    "filename": "C4_031_MorOnline_A8.pdf",
    "sizeBytes": 34172577
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1OiwcDA5wp9efOprSfOO4H7jYkp5IPCZK",
    "filename": "C4_034_ORDERKUB_A5.pdf",
    "sizeBytes": 11876233
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1qnszljNv33MwODwIW9YvOiXaFSjTSrEa",
    "filename": "C4_034_ORDERKUB_A8.pdf",
    "sizeBytes": 20536345
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1IV2e1nOcvpnmY0olRj_sFey8xx4Qg4nn",
    "filename": "C4_035_OsseoLabs_A5.pdf",
    "sizeBytes": 2826483
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1fTwY4WDbZO8EVM8CWm3uThcuVZDHqXfX",
    "filename": "C4_035_OsseoLabs_A8.pdf",
    "sizeBytes": 1934263
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1zn8Zo2C_tj5yAI1f5w0YzEMry3_b_3-O",
    "filename": "C4_036_PAC MAN_A5.pdf",
    "sizeBytes": 5450955
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1ajSBh-EHEifnNpmJB2OYEvg5F6FbhKku",
    "filename": "C4_036_PAC MAN_A8.pdf",
    "sizeBytes": 6454390
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1J1BlRAmw7nULpvZBZgP8R2d7thO20VoA",
    "filename": "C4_037_PairCare_A5 (Pitch deck).pdf",
    "sizeBytes": 6187901
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1s0xwdFsypoqdvIvYwuO5OsrV8fNAlRJP",
    "filename": "C4_037_PairCare_A5.pdf",
    "sizeBytes": 53096
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1gsgiwwZ0nhdfisLiiqPR8csdD6M4-Smg",
    "filename": "C4_037_PairCare_A8 (2).pdf",
    "sizeBytes": 12055163
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1L2q7w38JM5v8SWe5v7hPPHlu8EwK6V7c",
    "filename": "C4_037_PairCare_A8.pdf",
    "sizeBytes": 13465689
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1DwN9lWxUyPSprRBrtXGeVuw1srif1ANG",
    "filename": "C4_038_Planet C_A5.pdf",
    "sizeBytes": 5740103
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1hEAnB9OgmBOtLTpWem6WhmJ90GBNuvKG",
    "filename": "C4_038_Planet C_A8 V2.pdf",
    "sizeBytes": 9178486
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "10AfhrppzDHb5j3BooNOrtEybe9-hXLR_",
    "filename": "C4_038_Planet C_A8.pdf",
    "sizeBytes": 8533489
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1D6ZJFiD1lJwjRO68b60IA-hBSTBnRA7u",
    "filename": "C4_039_Plant Origin_A5.pdf",
    "sizeBytes": 16373598
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1J1FAytpmhXiP3bP1aso4GrjWCkdTIBsm",
    "filename": "C4_039_Plant Origin_A8.pdf",
    "sizeBytes": 3350317
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1KA0uaqUGkhCtZe3ESE1OZkp96czb55z3",
    "filename": "C4_040_PolarBear100X_A5.pdf",
    "sizeBytes": 3491372
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1iTL8u9JFjnDeR7otmFLd_MShKHx1zXg6",
    "filename": "C4_040_PolarBear100X_A5(1).pdf",
    "sizeBytes": 3491372
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1X82FRZePlBkLf1Z641gisF2Q7l-NCAMd",
    "filename": "C4_040_PolarBear100X_A8.pdf",
    "sizeBytes": 1069229
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1hrz6edtgW8Cx4kau_rc0lyFyGU4tNUJ-",
    "filename": "C4_041_PreceptorAI_A5.pdf",
    "sizeBytes": 2217556
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1TV5tLEgBInRQ4nV4YTomjlCGVkt2K3Ba",
    "filename": "C4_041_PreceptorAI_A8.pdf",
    "sizeBytes": 4115697
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "16y2Szo_rvRNwm9dN224f0K27jf-8h6Th",
    "filename": "C4_042_ReadDee_A8.pdf",
    "sizeBytes": 102269535
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1EUgc5u1iySoco7Gl5-U4-MtlJ2BYkh4G",
    "filename": "C4_043_Remotion_A5.pdf",
    "sizeBytes": 16044605
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1bvcTmlnW1UtJUzmyj2--kTkjFiOf6DeH",
    "filename": "C4_043_Remotion_A8.pdf",
    "sizeBytes": 11173967
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1ALjLS5jiLW_bFl-tlsVqN0Z1zJJG59Dh",
    "filename": "C4_044_Roller Truck_ A8.pdf",
    "sizeBytes": 542744
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1pFDzGkT86uTd-7GSHVDWmqWFok0elQiD",
    "filename": "C4_044_Roller Truck_A5.pdf",
    "sizeBytes": 14557636
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1xM1CG-zV5GcPV094VorKRUDybqsIuTY-",
    "filename": "C4_045_S C M Technologies_A5.pdf",
    "sizeBytes": 5164726
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1yunYkrxFXeY9LjzCFhOR6VLU8aEq-7M4",
    "filename": "C4_045_S C M Technologies_A8.pdf",
    "sizeBytes": 11882819
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1pXTTKBmQ2RhpMc363QagfOo4xfv6UfFo",
    "filename": "C4_045_S C M Technologies_A8.pdf",
    "sizeBytes": 118810
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1YpXjHvNKbYDpZKW-KkOvS-_3I91NSBGs",
    "filename": "C4_046_S2S Selected_A5.pdf",
    "sizeBytes": 2376369
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1x8W66J5mSuFxBpCaS-IKFiZCD_5bwsGH",
    "filename": "C4_046_S2S Selected_A8.pdf",
    "sizeBytes": 7457077
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1rY-W-0nWZaexXMHnKGWJK8QWjLaP9rN5",
    "filename": "C4_047_SABLE_A5.pdf",
    "sizeBytes": 9452138
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1iY2yEWQR-N13zb00MK5d7g63bzIppKdk",
    "filename": "C4_047_SABLE_A8 (1).pdf",
    "sizeBytes": 9364538
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1XvuFGJF6JKLPx_n6UPV44skg-hyqXk8H",
    "filename": "C4_047_Sable_analytics_A98 (1).pdf",
    "sizeBytes": 9364538
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "106cUW8fY8QyN7h1DV2mFY0rEiHEXf3z5",
    "filename": "C4_048_SATI_A5.pdf",
    "sizeBytes": 86907178
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "16l7AS79Jw5v2WdRnyr438wpUCKH_CcWi",
    "filename": "C4_048_SATI_A8.pdf",
    "sizeBytes": 71848810
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "18PuD__q0T5QPMu9tf_FSFBRJhI7L201h",
    "filename": "C4_049_Sense Info Tech_A5.pdf",
    "sizeBytes": 271650
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1ryMhAgqExiroEqQ2Kf5DlnQbhrcNBFWl",
    "filename": "C4_049_SENSE INFO TECH_A8.pdf",
    "sizeBytes": 508100
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1ENfBs98WYVcbg7_0ilWefm3MaBOQZ6je",
    "filename": "C4_050_Simply Creation_A5.pdf",
    "sizeBytes": 16353255
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1iPZt7byf9mQw7_7_6NVNF99zyWITFZYH",
    "filename": "C4_050_Simply Creation_A8.pdf",
    "sizeBytes": 30269118
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1nF2uzqtntkUtb4JfKLP2OcPGqhJIWfYr",
    "filename": "C4_052_SMART Sense_A5.pdf",
    "sizeBytes": 7807193
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1BvejqC93H9LqeYDB8O-ft4ITok6NV0tE",
    "filename": "C4_052_SMART Sense_A8.pdf",
    "sizeBytes": 11617070
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1rLEHrnpS7gMRj2hX7Pa1SeLclqvPot1r",
    "filename": "C4_054_Talent Wizard_A5.pdf",
    "sizeBytes": 7713974
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1MhsYEA_r8QCf5qsYx7-I-MfUqelZYamR",
    "filename": "C4_054_Talent Wizard_A8.pdf",
    "sizeBytes": 11368188
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1eDSuYzUHbR1qROGfIIshSCreZSvqLR3a",
    "filename": "C4_055_Tambaan.co_A5.pdf",
    "sizeBytes": 67184750
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1PzFZhoJ6K8392O1Yr5_0DGm5iCr_uVKV",
    "filename": "C4_055_Tambaan.co_A8_Pitch Desk.pdf",
    "sizeBytes": 62033173
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "17ZvHdCEFqoZOI3eIXd4NPkGNinVBpwNn",
    "filename": "C4_056_ToBeJourney_A5.pdf",
    "sizeBytes": 8802926
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1HEQDPbuo24cplV0ceops4aiudGHsUHuR",
    "filename": "C4_058_Unwrap_A5.pdf",
    "sizeBytes": 10585485
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1FKeIa1Xk6OqdRJ8M-qEPPWEtQBzDLQJh",
    "filename": "C4_058_Unwrap_A8.pdf",
    "sizeBytes": 5467792
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1bDyrtlJHniIFS-IlIcJPW4rFKNrpMiwj",
    "filename": "C4_059_View Passion_A5.pdf",
    "sizeBytes": 5385843
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "101Pm0aUnvrB_KVjfBqsUgsfBRJaB9bw9",
    "filename": "C4_059_view Passion_A8.pdf",
    "sizeBytes": 2407626
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "13mOuyq1oNyaheAAdcsDUGAcLInXYHoQ_",
    "filename": "C4_061_Wake Up Waste_A5.pdf",
    "sizeBytes": 3190439
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1HZaHnzo7SWnINaoesCDq6zMucvDL25o8",
    "filename": "C4_061_Wake Up Waste_A8.pdf",
    "sizeBytes": 3102916
  },
  {
    "cohortId": "C4",
    "slot": "a5",
    "fileId": "1e9VRPWaXAlXVpMHyLw_BGcZpbIAnPZ5U",
    "filename": "C4_062_Wellios_A5.pdf",
    "sizeBytes": 7984602
  },
  {
    "cohortId": "C4",
    "slot": "a8",
    "fileId": "1p0x96dmV5Tii-8kTcc7vIDDPbJEUzS1d",
    "filename": "C4_062_Wellios_A8.pdf",
    "sizeBytes": 7755090
  }
]

const COHORT_LABELS: Record<string, string> = Object.fromEntries(EXAMPLE_COHORTS.map((cohort) => [cohort.id, cohort.label]))

function cleanFilename(filename: string, cohortId: string) {
  return filename
    .replace(/\.pdf$/i, '')
    .replace(/_A[58]$/i, '')
    .replace(new RegExp(`^${cohortId}_[0-9]{3}_`, 'i'), '')
    .replace(new RegExp(`^${cohortId}_`, 'i'), '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unnamed'
}

function sourcePairInfo(source: ExampleSource) {
  const numbered = new RegExp(`^${source.cohortId}_(\\d{3})(?=_)`, 'i').exec(source.filename)
  if (numbered) return { id: `${source.cohortId.toLowerCase()}-${numbered[1]}`, teamNumber: numbered[1] }
  const displayName = cleanFilename(source.filename, source.cohortId)
  return { id: `${source.cohortId.toLowerCase()}-${slugify(displayName)}`, teamNumber: null }
}

export function buildExampleGroups(sources: ExampleSource[] = EXAMPLE_SOURCES): ExampleGroup[] {
  const groups = new Map<string, ExampleGroup>()
  for (const source of sources) {
    const pairInfo = sourcePairInfo(source)
    const existing = groups.get(pairInfo.id)
    const group = existing ?? {
      id: pairInfo.id,
      cohortId: source.cohortId,
      cohortLabel: COHORT_LABELS[source.cohortId] ?? source.cohortId,
      teamNumber: pairInfo.teamNumber,
      displayName: cleanFilename(source.filename, source.cohortId),
      sources: { a5: [], a8: [] },
      status: 'partial' as ExampleGroupStatus,
    }
    group.sources[source.slot].push(source)
    if (source.slot === 'a5' || !existing) group.displayName = cleanFilename(source.filename, source.cohortId)
    groups.set(pairInfo.id, group)
  }
  for (const group of groups.values()) {
    group.sources.a5.sort((left, right) => left.filename.localeCompare(right.filename))
    group.sources.a8.sort((left, right) => left.filename.localeCompare(right.filename))
    const hasBoth = group.sources.a5.length > 0 && group.sources.a8.length > 0
    const hasDuplicates = group.sources.a5.length > 1 || group.sources.a8.length > 1
    group.status = hasDuplicates ? 'ambiguous' : hasBoth ? 'complete' : 'partial'
  }
  return [...groups.values()].sort((left, right) => {
    const cohortOrder = left.cohortId.localeCompare(right.cohortId)
    if (cohortOrder !== 0) return cohortOrder
    if (left.teamNumber && right.teamNumber) return Number(left.teamNumber) - Number(right.teamNumber)
    if (left.teamNumber) return -1
    if (right.teamNumber) return 1
    return left.displayName.localeCompare(right.displayName)
  })
}

export const EXAMPLE_GROUPS = buildExampleGroups()

export function findExampleGroup(id: string) { return EXAMPLE_GROUPS.find((group) => group.id === id) ?? null }

export function exampleAssetUrl(groupId: string, slot: ExampleSlot, variantIndex = 0) {
  const query = variantIndex > 0 ? `?variant=${variantIndex}` : ''
  return `/api/examples/${encodeURIComponent(groupId)}/${slot}${query}`
}
