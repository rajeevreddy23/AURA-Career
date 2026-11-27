/* Generated from the teacher character sheets: pose cut-outs in /public/teachers/poses/<teacher>/<pose>.webp.
 * a = width/height, m = mouth [x, y, width] as fractions of the image (for lip-sync). */
import type { Avatar3DGesture } from '@/components/classroom/avatarTypes';

export interface PoseInfo { a: number; m?: [number, number, number] }
export const POSES: Record<string, Record<string, PoseInfo>> = {
 "coach": {
  "explain": {
   "a": 0.3636,
   "m": [
    0.5153,
    0.1481,
    0.0907
   ]
  },
  "idle": {
   "a": 0.2855,
   "m": [
    0.6164,
    0.144,
    0.1154
   ]
  },
  "important": {
   "a": 0.3273,
   "m": [
    0.5927,
    0.145,
    0.1007
   ]
  },
  "intro": {
   "a": 0.4491,
   "m": [
    0.4247,
    0.1489,
    0.0734
   ]
  },
  "question": {
   "a": 0.3009,
   "m": [
    0.4565,
    0.147,
    0.1094
   ]
  },
  "summary": {
   "a": 0.5855,
   "m": [
    0.4975,
    0.1582,
    0.0564
   ]
  },
  "write": {
   "a": 0.4145
  }
 },
 "expert": {
  "arms": {
   "a": 0.7089,
   "m": [
    0.4227,
    0.3139,
    0.1411
   ]
  },
  "celebrate": {
   "a": 1.0223,
   "m": [
    0.4443,
    0.3256,
    0.0978
   ]
  },
  "explain": {
   "a": 1.3101,
   "m": [
    0.507,
    0.3655,
    0.0763
   ]
  },
  "idle": {
   "a": 0.8534,
   "m": [
    0.386,
    0.3328,
    0.1172
   ]
  },
  "info": {
   "a": 0.9381,
   "m": [
    0.4102,
    0.3728,
    0.1066
   ]
  },
  "ok": {
   "a": 0.8626,
   "m": [
    0.47,
    0.3555,
    0.1159
   ]
  },
  "point": {
   "a": 0.8246,
   "m": [
    0.3593,
    0.368,
    0.1213
   ]
  },
  "present": {
   "a": 1.3156,
   "m": [
    0.2747,
    0.365,
    0.076
   ]
  },
  "think": {
   "a": 0.8323,
   "m": [
    0.32,
    0.3983,
    0.1201
   ]
  },
  "thumbs": {
   "a": 0.9335,
   "m": [
    0.4405,
    0.3605,
    0.1071
   ]
  }
 },
 "friend": {
  "hip": {
   "a": 0.2927,
   "m": [
    0.51,
    0.178,
    0.1126
   ]
  },
  "idle": {
   "a": 0.2936,
   "m": [
    0.54,
    0.1729,
    0.1122
   ]
  },
  "peace": {
   "a": 0.36,
   "m": [
    0.5,
    0.183,
    0.0915
   ]
  },
  "stand": {
   "a": 0.2755,
   "m": [
    0.4412,
    0.1571,
    0.1194
   ]
  },
  "think": {
   "a": 0.2955,
   "m": [
    0.62,
    0.165,
    0.1116
   ]
  },
  "three4": {
   "a": 0.3164,
   "m": [
    0.475,
    0.17,
    0.1041
   ]
  },
  "walk": {
   "a": 0.4009,
   "m": [
    0.54,
    0.164,
    0.0822
   ]
  },
  "explain": {
   "a": 0.5,
   "m": [
    0.5,
    0.16,
    0.0659
   ]
  },
  "discuss": {
   "a": 0.44,
   "m": [
    0.53,
    0.15,
    0.075
   ]
  },
  "teach": {
   "a": 0.44,
   "m": [
    0.55,
    0.134,
    0.0749
   ]
  },
  "point": {
   "a": 0.3982,
   "m": [
    0.45,
    0.16,
    0.0828
   ]
  },
  "write": {
   "a": 0.4236
  }
 },
 "professor": {
  "hip": {
   "a": 0.3555,
   "m": [
    0.44,
    0.134,
    0.0927
   ]
  },
  "idle": {
   "a": 0.3036,
   "m": [
    0.56,
    0.135,
    0.1086
   ]
  },
  "peace": {
   "a": 0.3136,
   "m": [
    0.49,
    0.125,
    0.1049
   ]
  },
  "stand": {
   "a": 0.2936,
   "m": [
    0.53,
    0.127,
    0.1122
   ]
  },
  "think": {
   "a": 0.3136,
   "m": [
    0.6,
    0.136,
    0.1052
   ]
  },
  "three4": {
   "a": 0.2809,
   "m": [
    0.54,
    0.126,
    0.1173
   ]
  },
  "walk": {
   "a": 0.5064,
   "m": [
    0.52,
    0.13,
    0.0651
   ]
  },
  "explain": {
   "a": 0.5,
   "m": [
    0.5,
    0.16,
    0.0659
   ]
  },
  "discuss": {
   "a": 0.44,
   "m": [
    0.53,
    0.15,
    0.075
   ]
  },
  "teach": {
   "a": 0.44,
   "m": [
    0.55,
    0.134,
    0.0749
   ]
  },
  "point": {
   "a": 0.3982,
   "m": [
    0.45,
    0.16,
    0.0828
   ]
  },
  "write": {
   "a": 0.4236
  }
 },
 "simplifier": {
  "discuss": {
   "a": 0.44,
   "m": [
    0.53,
    0.15,
    0.075
   ]
  },
  "explain": {
   "a": 0.5,
   "m": [
    0.5,
    0.16,
    0.0659
   ]
  },
  "idle": {
   "a": 0.2955,
   "m": [
    0.54,
    0.145,
    0.1116
   ]
  },
  "point": {
   "a": 0.3982,
   "m": [
    0.45,
    0.16,
    0.0828
   ]
  },
  "teach": {
   "a": 0.44,
   "m": [
    0.55,
    0.134,
    0.0749
   ]
  },
  "think": {
   "a": 0.2655,
   "m": [
    0.53,
    0.166,
    0.1241
   ]
  },
  "write": {
   "a": 0.4236
  }
 }
};

/** Which poses a teacher uses for each board action (several = the teacher varies between them). */
export const GESTURE_POSES: Record<string, Record<Avatar3DGesture, string[]>> = {
 "professor": {
  "idle": [
   "idle",
   "stand"
  ],
  "explain": [
   "explain",
   "discuss",
   "teach",
   "hip"
  ],
  "point": [
   "point"
  ],
  "write": [
   "write"
  ],
  "count": [
   "teach",
   "peace"
  ],
  "think": [
   "think"
  ],
  "wave": [
   "peace"
  ],
  "listen": [
   "stand"
  ],
  "celebrate": [
   "peace",
   "explain"
  ]
 },
 "friend": {
  "idle": [
   "idle",
   "stand"
  ],
  "explain": [
   "explain",
   "discuss",
   "teach",
   "hip"
  ],
  "point": [
   "point"
  ],
  "write": [
   "write"
  ],
  "count": [
   "teach",
   "peace"
  ],
  "think": [
   "think"
  ],
  "wave": [
   "peace"
  ],
  "listen": [
   "stand"
  ],
  "celebrate": [
   "peace",
   "explain"
  ]
 },
 "simplifier": {
  "idle": [
   "idle"
  ],
  "explain": [
   "explain",
   "discuss",
   "teach"
  ],
  "point": [
   "point"
  ],
  "write": [
   "write"
  ],
  "count": [
   "teach",
   "discuss"
  ],
  "think": [
   "think"
  ],
  "wave": [
   "explain"
  ],
  "listen": [
   "idle"
  ],
  "celebrate": [
   "explain"
  ]
 },
 "coach": {
  "idle": [
   "idle"
  ],
  "explain": [
   "explain",
   "intro",
   "summary"
  ],
  "point": [
   "important",
   "intro"
  ],
  "write": [
   "write"
  ],
  "count": [
   "important"
  ],
  "think": [
   "question"
  ],
  "wave": [
   "intro"
  ],
  "listen": [
   "idle"
  ],
  "celebrate": [
   "summary"
  ]
 },
 "expert": {
  "idle": [
   "idle",
   "arms"
  ],
  "explain": [
   "explain",
   "present",
   "info"
  ],
  "point": [
   "point",
   "present"
  ],
  "write": [
   "present"
  ],
  "count": [
   "ok",
   "info"
  ],
  "think": [
   "think"
  ],
  "wave": [
   "info"
  ],
  "listen": [
   "arms"
  ],
  "celebrate": [
   "celebrate",
   "thumbs"
  ]
 }
};

/** Half-body characters are framed from the waist up. */
export const HALF_BODY: Record<string, boolean> = { expert: true };

export const poseSrc = (teacher: string, pose: string) => `/teachers/poses/${teacher}/${pose}.webp`;
