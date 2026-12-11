package space

// Access is what someone may do on a board.
type Access struct {
	See   bool `json:"see"`
	Place bool `json:"place"` // on top of this: a pseudo there, and the board not ended
	Admin bool `json:"admin"` // moderate (fill, ban), invite, change roles and settings
	Own   bool `json:"own"`   // all of Admin, plus name the space's owners and administrators, create and delete boards
}

// Who is someone, as far as rights go: signed in or not, a site admin (ADMIN_IDS) or not, and their roles
// on the board's space and on the board.
type Who struct {
	SignedIn  bool
	SiteAdmin bool
	SpaceRole string
	Role      string
}

// Rights computes what someone may do on a board. The team (site admins, the space's owners and
// administrators, the board's administrators) may do everything there; then the board's two settings
// decide. A ban takes every right away, but seeing a board everyone sees: signing out would show it anyway.
func Rights(board *Board, who Who) Access {
	own := who.SiteAdmin || who.SpaceRole == Owner
	team := own || who.SpaceRole == Admin || who.Role == Admin
	if team {
		return Access{See: true, Place: true, Admin: true, Own: own}
	}
	if who.Role == Banned {
		return Access{See: board.See == Everyone}
	}
	invited := who.Role == Player || who.Role == Viewer
	see := board.See == Everyone || board.See == SignedIn && who.SignedIn || invited
	place := who.SignedIn && see && who.Role != Viewer &&
		(board.Place == SignedIn || board.Place == Invited && who.Role == Player)
	return Access{See: see, Place: place}
}
