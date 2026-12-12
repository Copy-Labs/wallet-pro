import { Avatar, Button, DropdownMenu, Text } from '@radix-ui/themes';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { lockWallet } from '~services/security';

/**
 * Profile menu. There is no hosted auth in this wallet yet, so the menu shows
 * a local placeholder identity plus wallet actions.
 */
export default function ProfileDropdown() {
  const navigate = useNavigate();

  const handleSignin = () => {
    toast('Sign-in is not available in this build.');
  };

  const handleLock = async () => {
    await lockWallet();
    toast('Wallet has been locked.');
    navigate('/unlock');
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <Button asChild variant="soft" radius={'full'} style={{ padding: 0 }}>
          <Avatar
            size="3"
            src={
              'https://api.dicebear.com/9.x/big-smile/svg?hair=curlyShortHair&mouth=openedSmile&eyes=normal&accessories=glasses'
            }
            fallback="ME"
            radius="full"
            style={{ padding: '2px', border: '2px solid #444444' }}
          />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        <DropdownMenu.Item onClick={() => navigate('/settings')}>
          <Text weight={'bold'}>Wallet Pro</Text>
        </DropdownMenu.Item>
        <DropdownMenu.Item shortcut="⌘ E" onClick={handleSignin}>
          <Text>Signin</Text>
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item shortcut="⌘ N">Archive</DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item>Share</DropdownMenu.Item>
        <DropdownMenu.Item>Add to favorites</DropdownMenu.Item>
        <DropdownMenu.Item shortcut={''} onClick={handleLock}>
          Lock Wallet
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item shortcut="⌘ ⌫" color="red">
          Delete Account
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
