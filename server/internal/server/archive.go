package server

import (
	"context"
	"fmt"
	"log"
	"time"
)

// archiveLoop, every archiveEvery, moves the paint journals' finished days from Redis to files.
func (s *Server) archiveLoop(ctx context.Context) {
	t := time.NewTicker(s.archiveEvery)
	defer t.Stop()
	for {
		select {
		case <-t.C:
			if err := s.archive(ctx); err != nil {
				log.Println("archive:", err)
			}
		case <-ctx.Done():
			return
		}
	}
}

// archive runs one archive round; the first failure stops it, and the next round tries again.
func (s *Server) archive(ctx context.Context) error {
	boards, err := s.spaces.AllBoards(ctx)
	if err != nil {
		return err
	}
	for i := range boards {
		if err := s.liveBoard(&boards[i]).store.ArchiveJournal(ctx, s.opts.JournalDir, s.now().UnixMilli()); err != nil {
			return fmt.Errorf("journal of %s: %w", boards[i].ID, err)
		}
	}
	return nil
}
