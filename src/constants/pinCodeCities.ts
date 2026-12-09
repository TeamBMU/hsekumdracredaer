/**
 * Indian PIN code prefixes of major cities, used when the city name on a card
 * is misread or missing ("... 560038" -> Bengaluru).
 * The longest matching prefix wins, so "4006" (Thane) beats "400" (Mumbai).
 * `null` means "known prefix, but no single city" - the city is left empty.
 * City names match src/constants/indianCities.ts.
 */
export const PIN_PREFIX_CITIES: Record<string, string | null> = {
  // North
  "110": "Delhi",
  "122": "Gurugram",
  "121": "Faridabad",
  "2013": "Noida",
  "201": "Ghaziabad",
  "160": "Chandigarh",
  "141": "Ludhiana",
  "143": "Amritsar",
  "171": "Shimla",
  "180": "Jammu",
  "190": "Srinagar",
  "248": "Dehradun",
  "226": "Lucknow",
  "208": "Kanpur",
  "221": "Varanasi",
  "282": "Agra",
  "302": "Jaipur",
  // West
  "400": "Mumbai",
  "4006": "Thane",
  "4007": null, // Navi Mumbai
  "411": "Pune",
  "412": null, // Pune district
  "422": "Nashik",
  "431": "Aurangabad",
  "440": "Nagpur",
  "403": "Goa",
  "380": "Ahmedabad",
  "395": "Surat",
  "390": "Vadodara",
  "360": "Rajkot",
  // Central / East
  "452": "Indore",
  "462": "Bhopal",
  "492": "Raipur",
  "700": "Kolkata",
  "711": "Howrah",
  "751": "Bhubaneswar",
  "781": "Guwahati",
  "800": "Patna",
  "834": "Ranchi",
  "831": "Jamshedpur",
  // South
  "560": "Bengaluru",
  "570": "Mysuru",
  "575": "Mangaluru",
  "600": "Chennai",
  "641": "Coimbatore",
  "625": "Madurai",
  "620": "Tiruchirappalli",
  "500": "Hyderabad",
  "530": "Visakhapatnam",
  "520": "Vijayawada",
  "682": "Kochi",
  "695": "Thiruvananthapuram",
  "673": "Kozhikode",
};
