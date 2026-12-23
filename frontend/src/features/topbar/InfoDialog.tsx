import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import { useState } from "react";

/**
 * An info icon, which opens a modal with the story that the app is named for.
 */
export const InfoDialog = () => {
	const [open, setOpen] = useState(false);
	return (
		<>
			<IconButton
				aria-label="About"
				data-tour="about"
				color="primary"
				onClick={() => setOpen(true)}
				sx={{ flexShrink: 0 }}
			>
				<InfoOutlinedIcon />
			</IconButton>
			<Dialog
				aria-labelledby="info-dialog-title"
				maxWidth="sm"
				onClose={() => setOpen(false)}
				open={open}
				scroll="paper"
			>
				<DialogTitle id="info-dialog-title">About</DialogTitle>
				<DialogContent dividers>
					<Typography>
						<strong>On Exactitude in Science</strong>
					</Typography>
					<Typography>
						Jorge Luis Borges, <em>Collected Fictions</em>, translated by Andrew
						Hurley:
					</Typography>
					<blockquote>
						<Typography>
							…In that Empire, the Art of Cartography attained such Perfection
							that the map of a single Province occupied the entirety of a City,
							and the map of the Empire, the entirety of a Province. In time,
							those Unconscionable Maps no longer satisfied, and the
							Cartographers Guilds struck a Map of the Empire whose size was
							that of the Empire, and which coincided point for point with it.
							The following Generations, who were not so fond of the Study of
							Cartography as their Forebears had been, saw that that vast Map
							was Useless, and not without some Pitilessness was it, that they
							delivered it up to the Inclemencies of Sun and Winters. In the
							Deserts of the West, still today, there are Tattered Ruins of that
							Map, inhabited by Animals and Beggars; in all the Land there is no
							other Relic of the Disciplines of Geography.
						</Typography>
						<br />
						<Typography>
							- Suarez Miranda, <em>Viajes devarones prudentes</em>, Libro IV,
							Cap. XLV, Lerida, 1658
						</Typography>
					</blockquote>
					<Divider sx={{ mb: 2 }} />
					<Typography>
						Data from{" "}
						<a
							href="https://discogs.com"
							target="_blank"
							rel="noopener noreferrer"
						>
							Discogs
						</a>
						.
					</Typography>
					<Typography>
						Design by{" "}
						<a
							href="https://josephine-wolf-oberholtzer.com"
							target="_blank"
							rel="noopener noreferrer"
						>
							Joséphine Wolf Oberholtzer
						</a>
						.
					</Typography>
					<Typography>
						Like what you see?{" "}
						<a
							href="https://ko-fi.com/josephinexoxo"
							target="_blank"
							rel="noopener noreferrer"
						>
							Throw her some bones on Ko-fi
						</a>
						.
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setOpen(false)}>Close</Button>
				</DialogActions>
			</Dialog>
		</>
	);
};
