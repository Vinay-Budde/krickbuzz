export interface TeamRoster {
  name: string;
  shortName: string;
  batters: string[];
  bowlers: string[];
}

export const TEAM_ROSTERS: Record<string, TeamRoster> = {
  'Mumbai Titans': {
    name: 'Mumbai Titans',
    shortName: 'MUM',
    batters: [
      'Aarav Sharma',
      'Rohan Mehta',
      'Kabir Nair',
      'Vikram Iyer',
      'Siddharth Rao',
      'Arjun Deshmukh',
      'Pranav Joshi',
      'Karan Malhotra',
      'Nikhil Verma',
      'Harsh Kulkarni',
      'Dev Patel',
    ],
    bowlers: [
      'Dev Patel',
      'Harsh Kulkarni',
      'Nikhil Verma',
      'Karan Malhotra',
      'Pranav Joshi',
    ],
  },
  'Royal Strikers': {
    name: 'Royal Strikers',
    shortName: 'RYL',
    batters: [
      'Vihaan Reddy',
      'Aditya Singh',
      'Ishaan Kapoor',
      'Dhruv Menon',
      'Yash Choudhary',
      'Tanmay Gupta',
      'Raghav Bhatia',
      'Sameer Khan',
      'Varun Pillai',
      'Omkar Sawant',
      'Zain Qureshi',
    ],
    bowlers: [
      'Zain Qureshi',
      'Omkar Sawant',
      'Varun Pillai',
      'Sameer Khan',
      'Raghav Bhatia',
    ],
  },
  'Chennai Kings': {
    name: 'Chennai Kings',
    shortName: 'CHE',
    batters: [
      'Karthik Subramanian',
      'Mahesh Iyer',
      'Surya Krishnan',
      'Anirudh Rao',
      'Deepak Sundar',
      'Balaji Natarajan',
      'Gautam Venkat',
      'Ashwin Raman',
      'Vishal Menon',
      'Naveen Kumar',
      'Pradeep Raj',
    ],
    bowlers: [
      'Pradeep Raj',
      'Naveen Kumar',
      'Ashwin Raman',
      'Gautam Venkat',
      'Deepak Sundar',
    ],
  },
  'Delhi Thunder': {
    name: 'Delhi Thunder',
    shortName: 'DEL',
    batters: [
      'Rishabh Arora',
      'Shubham Tiwari',
      'Aman Khurana',
      'Manish Sethi',
      'Kunal Bansal',
      'Tushar Jain',
      'Sagar Rawat',
      'Mohit Grover',
      'Ankit Yadav',
      'Piyush Saxena',
      'Nitin Mishra',
    ],
    bowlers: [
      'Nitin Mishra',
      'Piyush Saxena',
      'Ankit Yadav',
      'Mohit Grover',
      'Sagar Rawat',
    ],
  },
};

export function getRoster(teamName: string): TeamRoster {
  return (
    TEAM_ROSTERS[teamName] ?? {
      name: teamName,
      shortName: teamName.slice(0, 3).toUpperCase(),
      batters: Array.from({ length: 11 }, (_, i) => `${teamName} Batter ${i + 1}`),
      bowlers: Array.from({ length: 5 }, (_, i) => `${teamName} Bowler ${i + 1}`),
    }
  );
}
