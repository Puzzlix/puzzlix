// City vs City: the cities a player can play for. A fixed list keeps the leaderboard clean (no typos, no rude names).
// Shared by the site (city picker) and the score server (validation). Add cities here, then redeploy both.
export const CITIES = [
  // India
  'Mumbai', 'Delhi', 'Bengaluru', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune', 'Ahmedabad', 'Jaipur', 'Surat', 'Lucknow', 'Kanpur',
  'Nagpur', 'Indore', 'Bhopal', 'Patna', 'Vadodara', 'Ludhiana', 'Agra', 'Nashik', 'Rajkot', 'Varanasi', 'Amritsar', 'Chandigarh',
  'Coimbatore', 'Kochi', 'Thiruvananthapuram', 'Visakhapatnam', 'Vijayawada', 'Madurai', 'Mysuru', 'Mangaluru', 'Guwahati',
  'Bhubaneswar', 'Ranchi', 'Raipur', 'Dehradun', 'Goa', 'Noida', 'Gurugram', 'Thane', 'Navi Mumbai', 'Udaipur', 'Jodhpur',
  // World
  'New York', 'Los Angeles', 'Chicago', 'Houston', 'San Francisco', 'Seattle', 'Toronto', 'Vancouver', 'Mexico City',
  'São Paulo', 'Rio de Janeiro', 'Buenos Aires', 'Bogotá', 'Lima', 'London', 'Manchester', 'Dublin', 'Paris', 'Berlin',
  'Munich', 'Madrid', 'Barcelona', 'Lisbon', 'Rome', 'Milan', 'Amsterdam', 'Brussels', 'Zurich', 'Vienna', 'Stockholm',
  'Oslo', 'Copenhagen', 'Helsinki', 'Warsaw', 'Prague', 'Istanbul', 'Athens', 'Cairo', 'Lagos', 'Nairobi', 'Johannesburg',
  'Cape Town', 'Dubai', 'Abu Dhabi', 'Riyadh', 'Doha', 'Karachi', 'Lahore', 'Dhaka', 'Kathmandu', 'Colombo', 'Singapore',
  'Kuala Lumpur', 'Jakarta', 'Bangkok', 'Manila', 'Ho Chi Minh City', 'Hong Kong', 'Shanghai', 'Beijing', 'Seoul', 'Tokyo',
  'Osaka', 'Sydney', 'Melbourne', 'Auckland',
];
export const isCity = (c) => CITIES.includes(c);
