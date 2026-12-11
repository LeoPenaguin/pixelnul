package board

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/redis/go-redis/v9"
)

// Main is the public board's id.
const Main = "main"

// scanBatch is how many keys a SCAN step asks for.
const scanBatch = 500

// eachKey calls each with the keys matching the pattern, a batch at a time.
func eachKey(ctx context.Context, rdb redis.UniversalClient, pattern string, each func([]string) error) error {
	var cursor uint64
	for {
		keys, next, err := rdb.Scan(ctx, cursor, pattern, scanBatch).Result()
		if err != nil {
			return err
		}
		if len(keys) > 0 {
			if err := each(keys); err != nil {
				return err
			}
		}
		if cursor = next; cursor == 0 {
			return nil
		}
	}
}

// legacyPatterns are the public board's keys from before boards had their own prefix.
var legacyPatterns = []string{"chunk:*", "count:*", "time:*", "painter:*", "visitors:*", "stats:hourly", "journal", "reports"}

// MigrateMain gives the public board's keys from before several boards existed their prefix (chunk:0:0 becomes
// b:{main}:chunk:0:0), and moves its journal's day files from dir to dir/main. Run at start: once done, it
// finds nothing left to move. A key already under the prefix is kept, never overwritten.
func MigrateMain(ctx context.Context, rdb redis.UniversalClient, dir string) error {
	for _, pattern := range legacyPatterns {
		err := eachKey(ctx, rdb, pattern, func(keys []string) error {
			for _, key := range keys {
				if err := rdb.RenameNX(ctx, key, Prefix(Main)+key).Err(); err != nil {
					return fmt.Errorf("migrate %s: %w", key, err)
				}
			}
			return nil
		})
		if err != nil {
			return err
		}
	}
	return migrateJournalFiles(dir)
}

// migrateJournalFiles moves the day files at the top of dir into dir/main.
func migrateJournalFiles(dir string) error {
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".csv.gz") {
			continue
		}
		if err := os.MkdirAll(filepath.Join(dir, Main), 0o750); err != nil {
			return err
		}
		if err := os.Rename(filepath.Join(dir, entry.Name()), filepath.Join(dir, Main, entry.Name())); err != nil {
			return err
		}
	}
	return nil
}
