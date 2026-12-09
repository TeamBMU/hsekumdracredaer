import type { Card } from "@/types/card";

/**
 * TEMPORARY sample cards for designing and testing the industry section.
 * Replaced by real cards from Supabase in the database task.
 * Dates are fixed (not "now") so server and browser render the same.
 */

type SampleInput = [
  name: string,
  designation: string,
  company: string,
  phone: string,
  email: string,
  city: string,
  address: string,
  industrySlug: string,
  createdAt: string,
];

const rows: SampleInput[] = [
  ["Rahul Sharma", "Sales Manager", "Skyline Realty Pvt. Ltd.", "+91 98765 43210", "rahul@skylinerealty.in", "Mumbai", "3rd Floor, Orbit Tower, Andheri East, Mumbai 400069", "real-estate", "2026-12-08T10:15:00+05:30"],
  ["Neha Kapoor", "Director", "Urban Nest Developers", "+91 99300 11223", "neha@urbannest.in", "Pune", "Baner Road, Pune 411045", "real-estate", "2026-12-02T16:40:00+05:30"],
  ["Vikram Rao", "Founder", "Prime Plots & Estates", "+91 98450 77881", "vikram@primeplots.com", "Bengaluru", "HSR Layout, Bengaluru 560102", "real-estate", "2026-11-21T12:05:00+05:30"],
  ["Sanjay Mehta", "Channel Partner", "Mehta Properties", "+91 98200 44556", "sanjay@mehtaproperties.in", "Mumbai", "Bandra West, Mumbai 400050", "real-estate", "2026-10-14T11:30:00+05:30"],
  ["Ayesha Khan", "Branch Head", "Golden Key Realtors", "+91 97111 23456", "ayesha@goldenkey.in", "Gurugram", "Sector 29, Gurugram 122001", "real-estate", "2026-08-30T15:20:00+05:30"],

  ["Dr. Priya Nair", "Consultant Dentist", "Smile Care Dental Clinic", "+91 98450 12345", "drpriya@smilecare.com", "Bengaluru", "Indiranagar, Bengaluru 560038", "clinics", "2026-12-06T09:45:00+05:30"],
  ["Dr. Arjun Menon", "Physiotherapist", "MoveWell Physio Clinic", "+91 94470 66778", "arjun@movewell.in", "Kochi", "MG Road, Kochi 682016", "clinics", "2026-11-03T17:10:00+05:30"],
  ["Dr. Kavita Joshi", "Dermatologist", "Glow Skin Clinic", "+91 98220 33445", "kavita@glowskin.in", "Pune", "Koregaon Park, Pune 411001", "clinics", "2026-09-18T13:00:00+05:30"],

  ["Ankit Verma", "Founder & CEO", "NexGen Technologies", "+91 70000 12345", "ankit@nexgentech.io", "Pune", "Hinjewadi Phase 1, Pune 411057", "it-services", "2026-12-07T18:25:00+05:30"],
  ["Sneha Reddy", "Business Development Manager", "CloudKraft Solutions", "+91 90000 56789", "sneha@cloudkraft.in", "Hyderabad", "HITEC City, Hyderabad 500081", "it-services", "2026-11-28T10:50:00+05:30"],
  ["Rohit Bansal", "CTO", "Pixel Forge Infotech", "+91 98111 22334", "rohit@pixelforge.co.in", "Noida", "Sector 62, Noida 201301", "it-services", "2026-11-11T14:35:00+05:30"],
  ["Farhan Shaikh", "Project Lead", "BlueOrbit Software", "+91 99870 11223", "farhan@blueorbit.in", "Mumbai", "Powai, Mumbai 400076", "it-services", "2026-10-02T12:15:00+05:30"],
  ["Lakshmi Iyer", "HR Manager", "Infobyte Systems", "+91 94440 33221", "lakshmi@infobyte.in", "Chennai", "OMR, Chennai 600096", "it-services", "2026-07-22T16:00:00+05:30"],
  ["Karan Malhotra", "Sales Head", "DataPulse Analytics", "+91 98100 99887", "karan@datapulse.in", "Delhi", "Nehru Place, New Delhi 110019", "it-services", "2026-07-05T11:10:00+05:30"],

  ["CA Amit Gupta", "Partner", "Gupta & Associates", "+91 99110 22334", "amit@guptaca.co.in", "Noida", "Sector 18, Noida 201301", "ca-firms", "2026-12-04T15:30:00+05:30"],
  ["CA Pooja Agarwal", "Senior Associate", "Agarwal Jain & Co.", "+91 98290 55667", "pooja@agarwaljain.in", "Jaipur", "C-Scheme, Jaipur 302001", "ca-firms", "2026-10-25T10:00:00+05:30"],

  ["Meera Iyer", "Marketing Director", "Greenleaf Organic Foods", "+91 94440 55667", "meera@greenleaffoods.in", "Chennai", "Anna Salai, T. Nagar, Chennai 600017", "restaurants", "2026-12-01T19:30:00+05:30"],
  ["Rajesh Kumar", "Owner", "Spice Route Kitchen", "+91 98860 11223", "rajesh@spiceroute.in", "Bengaluru", "Koramangala, Bengaluru 560034", "restaurants", "2026-11-15T20:10:00+05:30"],
  ["Simran Kaur", "Operations Manager", "The Brew House Cafe", "+91 98150 44332", "simran@brewhouse.in", "Chandigarh", "Sector 17, Chandigarh 160017", "restaurants", "2026-09-09T18:45:00+05:30"],

  ["Divya Pillai", "Principal Designer", "Studio Linea Interiors", "+91 98950 22113", "divya@studiolinea.in", "Kochi", "Panampilly Nagar, Kochi 682036", "interior-design", "2026-12-05T14:00:00+05:30"],
  ["Harsh Patel", "Founder", "Casa Decor Studio", "+91 98250 66554", "harsh@casadecor.in", "Ahmedabad", "SG Highway, Ahmedabad 380054", "interior-design", "2026-10-19T11:25:00+05:30"],

  ["Manoj Tiwari", "Fleet Manager", "SwiftMove Logistics", "+91 98390 77665", "manoj@swiftmove.in", "Lucknow", "Gomti Nagar, Lucknow 226010", "logistics", "2026-11-25T09:15:00+05:30"],
  ["Suresh Babu", "Regional Head", "TransIndia Cargo", "+91 94430 88776", "suresh@transindiacargo.com", "Coimbatore", "Avinashi Road, Coimbatore 641018", "logistics", "2026-08-12T13:40:00+05:30"],

  ["Anjali Deshmukh", "Admissions Head", "Bright Future International School", "+91 98230 99001", "anjali@brightfuture.edu.in", "Nagpur", "Civil Lines, Nagpur 440001", "schools", "2026-11-30T10:30:00+05:30"],

  ["Nikhil Saxena", "Relationship Manager", "Secure Life Insurance", "+91 98390 12121", "nikhil@securelife.in", "Kanpur", "Mall Road, Kanpur 208001", "insurance", "2026-11-08T12:00:00+05:30"],
  ["Ritu Sharma", "Insurance Advisor", "SafeHands Insurance Brokers", "+91 98290 34343", "ritu@safehands.in", "Jaipur", "Malviya Nagar, Jaipur 302017", "insurance", "2026-07-28T16:30:00+05:30"],

  ["Gaurav Jain", "Managing Director", "SunPeak Solar Solutions", "+91 98260 45454", "gaurav@sunpeaksolar.in", "Indore", "Vijay Nagar, Indore 452010", "solar", "2026-12-03T11:45:00+05:30"],

  ["Tanvi Shah", "Creative Head", "Frame Story Photography", "+91 98980 56565", "tanvi@framestory.in", "Surat", "Vesu, Surat 395007", "photography", "2026-10-08T17:20:00+05:30"],
];

/** Sample cards that also have a back-side image */
const BACK_SIDE_IDS = ["sample-1", "sample-6", "sample-9", "sample-15", "sample-20", "sample-27"];
/** Sample cards without any image, to show the no-image fallback */
const NO_IMAGE_IDS = ["sample-28"];

function sampleImages(id: string): Card["images"] {
  if (NO_IMAGE_IDS.includes(id)) return { front: null, frontThumb: null, back: null, backThumb: null };
  const front = `/images/sample-cards/${id}-front.webp`;
  const back = BACK_SIDE_IDS.includes(id) ? `/images/sample-cards/${id}-back.webp` : null;
  // next/image makes the small list version automatically for local files
  return { front, frontThumb: front, back, backThumb: back };
}

export const SAMPLE_CARDS: Card[] = rows.map(
  ([name, designation, company, phone, email, city, address, industrySlug, createdAt], index) => ({
    id: `sample-${index + 1}`,
    name,
    designation,
    company,
    phone,
    email,
    website: `www.${email.split("@")[1]}`,
    address,
    city,
    industrySlug,
    notes: null,
    frontImagePath: "",
    backImagePath: null,
    rawText: null,
    createdBy: "sample",
    createdAt,
    updatedAt: createdAt,
    images: sampleImages(`sample-${index + 1}`),
  }),
);
