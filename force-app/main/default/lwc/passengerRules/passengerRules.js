// Single source of truth for passenger age and companion rules.
// Keep in sync with FlightBookingController.cls (INFANT_MAX_AGE / CHILD_MAX_AGE).

export const INFANT_MAX_AGE = 1;   // infant: under 2
export const CHILD_MAX_AGE = 13;   // child: 2 to 13, adult: 14+
export const MAX_SEATED = 9;       // adults + children (infants sit on a lap)

export const TYPE_INFO = {
    Adult: { label: 'Adult', range: `Age ${CHILD_MAX_AGE + 1}+` },
    Child: { label: 'Child', range: `Age 2–${CHILD_MAX_AGE}` },
    Infant: { label: 'Infant', range: 'Under 2 years' }
};

const pad = n => String(n).padStart(2, '0');

export function toIso(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseIso(iso) {
    if (!iso) {
        return null;
    }
    const [y, m, d] = String(iso).substring(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d);
}

// Completed years on the given date
export function ageOn(dobIso, onIso) {
    const dob = parseIso(dobIso);
    const on = parseIso(onIso) || new Date();
    if (!dob) {
        return null;
    }
    let age = on.getFullYear() - dob.getFullYear();
    const before =
        on.getMonth() < dob.getMonth() ||
        (on.getMonth() === dob.getMonth() && on.getDate() < dob.getDate());
    if (before) {
        age--;
    }
    return age;
}

export function typeForAge(age) {
    if (age === null || age === undefined) {
        return null;
    }
    if (age <= INFANT_MAX_AGE) {
        return 'Infant';
    }
    return age <= CHILD_MAX_AGE ? 'Child' : 'Adult';
}

function shiftYears(iso, years, extraDays = 0) {
    const d = parseIso(iso);
    d.setFullYear(d.getFullYear() + years);
    d.setDate(d.getDate() + extraDays);
    return toIso(d);
}

// Earliest / latest allowed date of birth for a passenger type on the travel date
export function dobBounds(type, travelIso) {
    const travel = travelIso || toIso(new Date());
    if (type === 'Infant') {
        return { min: shiftYears(travel, -2, 1), max: travel };
    }
    if (type === 'Child') {
        return {
            min: shiftYears(travel, -(CHILD_MAX_AGE + 1), 1),
            max: shiftYears(travel, -2)
        };
    }
    return { min: shiftYears(travel, -110), max: shiftYears(travel, -(CHILD_MAX_AGE + 1)) };
}

export function dobMessages(type) {
    if (type === 'Infant') {
        return {
            under: 'An infant must be under 2 years old on the travel date.',
            over: 'Date of birth cannot be after the travel date.'
        };
    }
    if (type === 'Child') {
        return {
            under: `A child must be ${CHILD_MAX_AGE} or younger on the travel date.`,
            over: 'A child must be at least 2 years old. Use an Infant ticket for under 2.'
        };
    }
    return {
        under: 'Please enter a valid date of birth.',
        over: `An adult must be at least ${CHILD_MAX_AGE + 1} years old. Use a Child ticket for ages 2–${CHILD_MAX_AGE}.`
    };
}

// Returns null when fine, else a readable reason.
export function companionViolation(adults, children, infants) {
    if (adults === 0 && (children > 0 || infants > 0)) {
        return 'Children and infants cannot travel alone. At least one adult is required.';
    }
    if (infants > adults) {
        return 'Each infant needs its own adult. Infants cannot outnumber adults.';
    }
    return null;
}

export function countTypes(passengers, getType) {
    const c = { Adult: 0, Child: 0, Infant: 0 };
    passengers.forEach(p => {
        const t = getType(p);
        if (c[t] !== undefined) {
            c[t]++;
        }
    });
    return c;
}
